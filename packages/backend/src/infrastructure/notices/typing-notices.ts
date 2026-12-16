import { sql, type Transaction } from 'kysely';
import { z } from 'zod';
import type { Database } from '../postgres/database.js';

/** The PostgreSQL channel of live typing signals. */
export const TYPING_NOTICE_CHANNEL = 'ks_friend_typing';

/**
 * Somebody is writing in a direct conversation (D-507): the universe of the person to tell, and which conversation. It
 * never says who, and it exists only while it is on its way: nothing stores it.
 */
export const TypingNoticeSchema = z.object({ v: z.literal(1), universeId: z.uuid(), conversationId: z.uuid() });
export type TypingNotice = z.infer<typeof TypingNoticeSchema>;

/**
 * Queues a `pg_notify` for one typing signal. PostgreSQL delivers it after the transaction commits and drops it on
 * rollback. Disposable: a lost signal is followed by the next one while the person goes on writing.
 */
export async function notifyFriendTyping(
  trx: Transaction<Database>,
  signal: { readonly universeId: string; readonly conversationId: string },
): Promise<void> {
  const notice: TypingNotice = { v: 1, universeId: signal.universeId, conversationId: signal.conversationId };
  await sql`select pg_notify(${TYPING_NOTICE_CHANNEL}, ${JSON.stringify(TypingNoticeSchema.parse(notice))})`.execute(
    trx,
  );
}
