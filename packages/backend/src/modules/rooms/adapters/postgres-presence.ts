import { sql } from 'kysely';
import { sharedTransactionOf } from '../../../infrastructure/postgres/personal-scope.js';
import type { PresenceStore } from '../application/ports.js';
import { allowanceWindowStart } from '../domain/residents/allowance.js';
import { residentPresent } from './resident-presence.js';

/**
 * Adds `ms` to the room's present-time of the UTC day of `now`, in one upsert. A row of an earlier day is replaced, so one row stays
 * for each room (migration 0146). A beat that falls across midnight counts wholly toward the day it landed in.
 */
async function addPresentTime(
  trx: ReturnType<typeof sharedTransactionOf>,
  roomId: string,
  now: Date,
  ms: number,
): Promise<void> {
  const day = allowanceWindowStart(now).toISOString().slice(0, 10);
  await sql`
    insert into rooms.room_presence_time (room_id, day, present_ms) values (${roomId}::uuid, ${day}::date, ${Math.round(ms)})
    on conflict (room_id) do update set
      present_ms = case when rooms.room_presence_time.day = excluded.day
        then rooms.room_presence_time.present_ms + excluded.present_ms else excluded.present_ms end,
      day = excluded.day`.execute(trx);
}

/**
 * Room presence rows (migration 0069): one lease per member, rewritten by the member's own presence command and
 * read only while fresh. Every method is one explicit query inside the room's lock; none decides access.
 */
export const presenceStore: PresenceStore = {
  async renew(lock, accountId, now, leaseMs) {
    const trx = sharedTransactionOf(lock.shared);
    const earlier = await trx
      .selectFrom('rooms.room_presence')
      .select('last_seen_at')
      .where('room_id', '=', lock.roomId)
      .where('account_id', '=', accountId)
      .executeTakeFirst();
    await trx
      .insertInto('rooms.room_presence')
      .values({ room_id: lock.roomId, account_id: accountId, last_seen_at: now })
      .onConflict((conflict) => conflict.columns(['room_id', 'account_id']).doUpdateSet({ last_seen_at: now }))
      .execute();
    const sinceMs = earlier === undefined ? undefined : now.getTime() - new Date(earlier.last_seen_at).getTime();
    const held = sinceMs !== undefined && sinceMs < leaseMs;
    // The person has had the room open since their last beat: that time is earned by the room's residents (the allowance's
    // person-hours). A lease that had lapsed earns nothing for the gap, and the first beat after one earns nothing yet.
    if (held && sinceMs > 0) await addPresentTime(trx, lock.roomId, now, sinceMs);
    return held ? 'renewed' : 'began';
  },

  async clear(lock, accountId) {
    const deleted = await sharedTransactionOf(lock.shared)
      .deleteFrom('rooms.room_presence')
      .where('room_id', '=', lock.roomId)
      .where('account_id', '=', accountId)
      .executeTakeFirst();
    return deleted.numDeletedRows > 0n;
  },

  async end(lock, accountId, now, leaseMs) {
    const trx = sharedTransactionOf(lock.shared);
    const earlier = await trx
      .selectFrom('rooms.room_presence')
      .select('last_seen_at')
      .where('room_id', '=', lock.roomId)
      .where('account_id', '=', accountId)
      .executeTakeFirst();
    if (earlier === undefined) return false;
    const seen = new Date(earlier.last_seen_at).getTime();
    const held = now.getTime() - seen < leaseMs;
    // The lease is "fresh" while it is newer than the lease length. Moving the time back to exactly that length ends it at once and
    // keeps the row, so the people panel can still say how long ago they were here (to the minute, at most). Never moved forward.
    if (held)
      await trx
        .updateTable('rooms.room_presence')
        .set({ last_seen_at: new Date(now.getTime() - leaseMs) })
        .where('room_id', '=', lock.roomId)
        .where('account_id', '=', accountId)
        .execute();
    return held;
  },

  async roster(lock, limit) {
    const rows = await sharedTransactionOf(lock.shared)
      .selectFrom('rooms.members as member')
      .leftJoin('rooms.room_presence as presence', (join) =>
        join.onRef('presence.room_id', '=', 'member.room_id').onRef('presence.account_id', '=', 'member.account_id'),
      )
      .select(['member.account_id', 'presence.last_seen_at'])
      .where('member.room_id', '=', lock.roomId)
      .where('member.ended_at', 'is', null)
      .orderBy(sql`presence.last_seen_at desc nulls last`)
      .orderBy('member.account_id')
      .limit(limit)
      .execute();
    return rows.map((row) => ({
      accountId: row.account_id,
      lastSeenAt: row.last_seen_at === null ? undefined : new Date(row.last_seen_at),
    }));
  },

  async fresh(lock, since, limit) {
    const rows = await sharedTransactionOf(lock.shared)
      .selectFrom('rooms.room_presence as presence')
      .innerJoin('rooms.members as member', (join) =>
        join.onRef('member.room_id', '=', 'presence.room_id').onRef('member.account_id', '=', 'presence.account_id'),
      )
      .select('presence.account_id')
      .where('presence.room_id', '=', lock.roomId)
      .where('presence.last_seen_at', '>', since)
      .where('member.ended_at', 'is', null)
      .orderBy('presence.last_seen_at', 'desc')
      .orderBy('presence.account_id')
      .limit(limit)
      .execute();
    return rows.map((row) => row.account_id);
  },

  async freshForResidents(lock, since, limit) {
    const rows = await sharedTransactionOf(lock.shared)
      .selectFrom('rooms.room_presence as presence')
      .innerJoin('rooms.members as member', (join) =>
        join.onRef('member.room_id', '=', 'presence.room_id').onRef('member.account_id', '=', 'presence.account_id'),
      )
      .select('presence.account_id')
      .where('presence.room_id', '=', lock.roomId)
      .where(residentPresent(since))
      .orderBy('presence.last_seen_at', 'desc')
      .orderBy('presence.account_id')
      .limit(limit)
      .execute();
    return rows.map((row) => row.account_id);
  },
};
