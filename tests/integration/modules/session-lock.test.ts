import { sql } from 'kysely';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import type { Database } from '@knowscroll/backend/infrastructure/postgres';
import {
  SESSION_LOCK_LOST,
  withSessionLock,
} from '../../../packages/backend/src/infrastructure/postgres/session-lock.js';
import { createTestDatabase, type TestDatabase } from '../support/database.js';

/** The lock a story, the gap loop and topic growth work under, and what happens to them when PostgreSQL drops its connection (real PostgreSQL). */
describe('the session lock of long work', () => {
  let database: TestDatabase<Database>;
  beforeAll(async () => {
    database = await createTestDatabase<Database>('session_lock');
  });
  afterAll(async () => {
    await database?.drop();
  });

  /** Ends the one connection of this database that holds an advisory lock, as a restart of PostgreSQL would. */
  const endHolder = async () => {
    const { rows } = await sql<{ ended: boolean }>`select pg_terminate_backend(held.pid) as ended from pg_locks held
      where held.locktype = 'advisory' and held.granted
        and held.database = (select oid from pg_database where datname = current_database())`.execute(database.db);
    expect(rows).toEqual([{ ended: true }]);
  };
  const lostOf = (held: AbortSignal) =>
    new Promise<unknown>((resolve) => {
      held.addEventListener('abort', () => resolve(held.reason), { once: true });
    });

  it('lets one at a time in, and the next one when it is done', async () => {
    const outer = await withSessionLock(database.db, 'ci.lock', async () => {
      expect(await withSessionLock(database.db, 'ci.lock', () => Promise.resolve('second'))).toBeUndefined();
      return 'first';
    });
    expect(outer).toBe('first');
    expect(await withSessionLock(database.db, 'ci.lock', () => Promise.resolve('second'))).toBe('second');
  });

  it('tells the work that its connection is gone, and the process and the lock live on', async () => {
    const work = withSessionLock(database.db, 'ci.lost', async (held) => {
      const lost = lostOf(held);
      await endHolder();
      await lost;
      held.throwIfAborted();
    });
    await expect(work).rejects.toThrow(SESSION_LOCK_LOST);
    // Nothing of the dead connection stays in the pool, and the lock is free for the next delivery.
    expect(await withSessionLock(database.db, 'ci.lost', () => Promise.resolve('again'))).toBe('again');
  });
});
