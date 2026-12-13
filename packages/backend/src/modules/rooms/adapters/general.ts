import type { Kysely } from 'kysely';
import type { Database } from '../../../infrastructure/postgres/database.js';
import { uuidv7 } from '../../../infrastructure/ids/index.js';

/**
 * Gives a room its General discussion if it has none: the place a member lands, made with the room. It is an
 * empty discussion with no starter, so a new room still has no message and no person in it.
 */
export async function ensureGeneral(db: Kysely<Database>, roomId: string, now: Date): Promise<void> {
  await db
    .insertInto('rooms.discussions')
    .values({
      discussion_id: uuidv7(),
      room_id: roomId,
      kind: 'general',
      title: 'General',
      last_activity_at: now,
      created_at: now,
    })
    .onConflict((conflict) => conflict.column('room_id').where('kind', '=', 'general').doNothing())
    .execute();
}
