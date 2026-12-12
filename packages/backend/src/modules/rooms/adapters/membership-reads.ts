import type { Kysely } from 'kysely';
import type { Database } from '../../../infrastructure/postgres/database.js';
import type { ReadRoomMembership } from '../public.js';

/**
 * Whether the account is a current member of the room, read on the pool: the socket gateway has no personal scope. A deleted room
 * has no members to the gateway, so nobody keeps listening to the hints of a room that is gone.
 */
export function readRoomMembership(db: Kysely<Database>): ReadRoomMembership {
  return async (accountId, roomId) => {
    const row = await db
      .selectFrom('rooms.members as member')
      .innerJoin('rooms.rooms as room', 'room.room_id', 'member.room_id')
      .select('member.account_id')
      .where('member.room_id', '=', roomId)
      .where('member.account_id', '=', accountId)
      .where('member.ended_at', 'is', null)
      .where('room.status', '<>', 'deleted')
      .executeTakeFirst();
    return row !== undefined;
  };
}
