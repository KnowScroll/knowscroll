import type { Kysely } from 'kysely';
import { poolOf, type Database } from './database.js';

/** Why `held` was aborted: the connection that held the lock is gone, and with it the lock. */
export const SESSION_LOCK_LOST = 'SESSION_LOCK_LOST';

const TRY_LOCK = 'select pg_try_advisory_lock(hashtextextended($1, 0)) as locked';
const UNLOCK = 'select pg_advisory_unlock(hashtextextended($1, 0))';

/**
 * Runs `work` only while this process holds a session-level advisory lock named `name`, taken with a try: when another holds it, returns `undefined`
 * and runs nothing. For work that must never overlap itself and that may call a model or the network, such as one story or one pass of the gap
 * loop's brief job (#674, D-414), so the lock is not a transaction's: one dedicated connection holds it and no transaction is open, and `work` is
 * not marked as inside one. It does its own database work on the pool, and the connection is out of the pool for as long as `work` runs.
 *
 * A connection that dies releases the lock with its session, so another process may start the same work. `held` is aborted at that moment, and
 * `work` has to stop at the next step. A client in use has no error listener of the pool's, so without the one here the loss would end the process.
 */
export async function withSessionLock<T>(
  db: Kysely<Database>,
  name: string,
  work: (held: AbortSignal) => Promise<T>,
): Promise<T | undefined> {
  const client = await poolOf(db).connect();
  const loss = new AbortController();
  const onError = (cause: Error) => {
    loss.abort(new Error(SESSION_LOCK_LOST, { cause }));
  };
  client.on('error', onError);
  // A connection that may still hold the lock never goes back to the pool: closing it is what frees the lock.
  let mayHoldLock = true;
  try {
    const { rows } = await client.query<{ locked: boolean }>(TRY_LOCK, [name]);
    if (rows[0]?.locked !== true) {
      mayHoldLock = false;
      return undefined;
    }
    try {
      return await work(loss.signal);
    } finally {
      // A failure to unlock never hides the outcome of `work`.
      mayHoldLock = await client.query(UNLOCK, [name]).then(
        () => false,
        () => true,
      );
    }
  } finally {
    client.off('error', onError);
    client.release(mayHoldLock);
  }
}
