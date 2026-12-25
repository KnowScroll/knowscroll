import { sql, type Kysely } from 'kysely';
import type { Database } from '../../../infrastructure/postgres/database.js';
import type { ReadRoomMembersAmong, ReadRoomMembership } from '../public.js';

/** The current members of a room. A deleted room has none, so nobody keeps listening to the hints of a room that is gone. */
function currentMembers(db: Kysely<Database>, roomId: string) {
  return db
    .selectFrom('rooms.members as member')
    .innerJoin('rooms.rooms as room', 'room.room_id', 'member.room_id')
    .select('member.account_id as accountId')
    .where('member.room_id', '=', roomId)
    .where('member.ended_at', 'is', null)
    .where('room.status', '<>', 'deleted');
}

/** Whether the account is a current member of the room, read on the pool: the socket gateway has no personal scope. */
export function readRoomMembership(db: Kysely<Database>): ReadRoomMembership {
  return async (accountId, roomId) => {
    const row = await currentMembers(db, roomId).where('member.account_id', '=', accountId).executeTakeFirst();
    return row !== undefined;
  };
}

/** Which of these accounts are current members of the room: one statement, however many are asked, none when nobody is. */
export function readRoomMembersAmong(db: Kysely<Database>): ReadRoomMembersAmong {
  return async (accountIds, roomId) => {
    if (accountIds.length === 0) return new Set<string>();
    const rows = await currentMembers(db, roomId)
      .where('member.account_id', '=', sql<string>`any(${accountIds}::uuid[])`)
      .execute();
    return new Set(rows.map((row) => row.accountId));
  };
}
