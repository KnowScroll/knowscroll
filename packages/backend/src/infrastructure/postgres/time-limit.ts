import { sql } from 'kysely';
import type { PersonalScopeTx } from '../../modules/identity/public.js';
import { transactionOf } from './personal-scope.js';

/** What a read with a time limit came to. */
export type WithinTime<T> = { readonly kind: 'done'; readonly value: T } | { readonly kind: 'too_slow' };

/** PostgreSQL stopped the statement: `query_canceled`, which is what a statement timeout raises. */
const wasStopped = (error: unknown): boolean =>
  typeof error === 'object' && error !== null && (error as { code?: unknown }).code === '57014';

/**
 * Runs a read inside an open personal transaction with a statement timeout of its own, shorter than the process's. Meant for a
 * read whose cost depends on what somebody typed: it must not hold the person's scope for long. A statement that takes longer is
 * stopped by PostgreSQL, the transaction goes on from the savepoint before it, and the answer is `too_slow`. Any other error
 * propagates. The read runs under a savepoint and must not write.
 */
export async function withTimeLimit<T>(
  scope: PersonalScopeTx,
  limitMs: number,
  read: () => Promise<T>,
): Promise<WithinTime<T>> {
  const trx = transactionOf(scope);
  const { rows } = await sql<{ timeout: string }>`select current_setting('statement_timeout') as timeout`.execute(trx);
  const previous = rows[0]?.timeout ?? '0';
  await sql`savepoint time_limit`.execute(trx);
  await sql`select set_config('statement_timeout', ${`${String(limitMs)}ms`}, true)`.execute(trx);
  try {
    const value = await read();
    await sql`select set_config('statement_timeout', ${previous}, true)`.execute(trx);
    await sql`release savepoint time_limit`.execute(trx);
    return { kind: 'done', value };
  } catch (error) {
    if (!wasStopped(error)) throw error;
    // Rolling back to the savepoint also puts the old timeout back.
    await sql`rollback to savepoint time_limit`.execute(trx);
    await sql`release savepoint time_limit`.execute(trx);
    return { kind: 'too_slow' };
  }
}
