import { sql, type Kysely } from 'kysely';
import type { Database } from '../../../infrastructure/postgres/database.js';
import { transactionOf } from '../../../infrastructure/postgres/personal-scope.js';
import type { InviteStore, ReadyRoom } from '../application/ports.js';
import { inviteOf } from './invite-row.js';
import { matchmakerStore } from './postgres-store.js';

/**
 * Matchmaker's invitations over PostgreSQL (migrations 0148 and 0149). The scope methods write the caller's own rows in their own
 * scope; reading the other invitations of one room, and marking the people a room opened for as joined, are Matchmaker's own
 * bookkeeping about a room and touch no personal content. The settle's methods work by room and hold no scope.
 */
export function inviteStore(db: Kysely<Database>): InviteStore {
  return {
    async insert(scope, accountId, invite) {
      const inserted = await transactionOf(scope)
        .insertInto('matchmaker.invites')
        .values({
          invite_id: invite.inviteId,
          room_id: invite.roomId,
          account_id: accountId,
          universe_id: scope.authority.universeId,
          sent_at: invite.sentAt,
          expires_at: invite.expiresAt,
          topic_kind: invite.topic.kind,
          topic_id: invite.topic.id,
        })
        .onConflict((conflict) => conflict.columns(['room_id', 'account_id']).doNothing())
        .returning('invite_id')
        .executeTakeFirst();
      return inserted === undefined ? 'exists' : 'inserted';
    },

    waiting: (scope, accountId, now) => matchmakerStore.waitingInvites(scope, accountId, now),

    async byId(scope, accountId, inviteId) {
      const row = await transactionOf(scope)
        .selectFrom('matchmaker.invites')
        .selectAll()
        .where('invite_id', '=', inviteId)
        .where('account_id', '=', accountId)
        .where('universe_id', '=', scope.authority.universeId)
        .executeTakeFirst();
      return row === undefined ? undefined : inviteOf(row);
    },

    async setAnswer(scope, inviteId, answer, now) {
      await transactionOf(scope)
        .updateTable('matchmaker.invites')
        .set({ answer, answered_at: now })
        .where('invite_id', '=', inviteId)
        .where('universe_id', '=', scope.authority.universeId)
        .execute();
    },

    async ofRoom(scope, roomId) {
      const rows = await transactionOf(scope)
        .selectFrom('matchmaker.invites')
        .selectAll()
        .where('room_id', '=', roomId)
        .orderBy('sent_at')
        .orderBy('invite_id')
        .execute();
      return rows.map(inviteOf);
    },

    async markJoined(scope, roomId, accountIds, now) {
      if (accountIds.length === 0) return;
      await transactionOf(scope)
        .updateTable('matchmaker.invites')
        .set({ joined_at: now })
        .where('room_id', '=', roomId)
        .where('account_id', 'in', [...accountIds])
        .where('joined_at', 'is', null)
        .execute();
    },

    async lapsedRooms(now, limit) {
      // The grouped read of a small table: a few rows for each person for each night they are matched.
      const rows = await sql<{ room_id: string }>`
        select room_id from matchmaker.invites
        group by room_id
        having max(expires_at) <= ${now} and bool_or(joined_at is not null) is not true
        order by max(expires_at), room_id limit ${limit}`.execute(db);
      return rows.rows.map((row) => row.room_id);
    },

    async readyRooms({ now, openAt, limit, hidden }) {
      // Only a room nobody is in yet (the other yeses came in the same moment). A yes counts while its invitation lasts; the one whose
      // scope opens the room has not lapsed, and is the first to have answered.
      const rows = await sql<{ room_id: string; universe_id: string; account_id: string; privacy_epoch: number }>`
        with ready as (
          select said.room_id from matchmaker.invites said
          where said.answer = 'yes' and said.expires_at > ${now} and said.room_id <> all(${[...hidden]}::uuid[])
          group by said.room_id
          having count(*) >= ${openAt} and not exists (
            select 1 from matchmaker.invites inside where inside.room_id = said.room_id and inside.joined_at is not null)
          order by said.room_id limit ${limit})
        select distinct on (invite.room_id) invite.room_id, invite.universe_id, invite.account_id, universe.privacy_epoch
        from ready
        join matchmaker.invites invite on invite.room_id = ready.room_id and invite.answer = 'yes'
          and invite.joined_at is null and invite.expires_at > ${now}
        join identity.universes universe on universe.id = invite.universe_id
        join identity.accounts account on account.id = universe.account_id
        where universe.status = 'active' and account.status = 'active' and universe.clear_operation_id is null
        order by invite.room_id, invite.answered_at, invite.invite_id`.execute(db);
      return rows.rows.map((row): ReadyRoom => ({
        roomId: row.room_id,
        person: { universeId: row.universe_id, privacyEpoch: row.privacy_epoch, accountId: row.account_id },
      }));
    },

    async waitingByRoom(roomIds, now) {
      if (roomIds.length === 0) return new Map();
      const rows = await sql<{ room_id: string; waiting: string }>`
        select room_id, count(*) as waiting from matchmaker.invites
        where room_id = any(${[...roomIds]}::uuid[]) and expires_at > ${now}
          and (answer is null or answer = 'yes') and joined_at is null
        group by room_id`.execute(db);
      return new Map(rows.rows.map((row): [string, number] => [row.room_id, Number(row.waiting)]));
    },

    async waitingPeople(now) {
      const rows = await sql<{ room_id: string; people: string[] }>`
        select room_id, array_agg(account_id::text) as people from matchmaker.invites
        where expires_at > ${now} and (answer is null or answer = 'yes') and joined_at is null
        group by room_id`.execute(db);
      return new Map(rows.rows.map((row) => [row.room_id, row.people]));
    },

    async keepWaiting({ roomIds, accountIds }, now, until) {
      if (roomIds.length === 0 || accountIds.length === 0) return;
      await sql`
        with free as (
          select invite_id from matchmaker.invites
          where room_id = any(${[...roomIds]}::uuid[]) and account_id = any(${[...accountIds]}::uuid[])
            and expires_at > ${now} and (answer is null or answer = 'yes') and joined_at is null
          for no key update skip locked)
        update matchmaker.invites invite set expires_at = ${until}
        from free where invite.invite_id = free.invite_id`.execute(db);
    },

    async invitedTo(roomId) {
      const rows = await db
        .selectFrom('matchmaker.invites')
        .select('account_id')
        .where('room_id', '=', roomId)
        .execute();
      return new Set(rows.map((row) => row.account_id));
    },

    async deleteForRooms(roomIds) {
      if (roomIds.length === 0) return 0;
      const result = await db
        .deleteFrom('matchmaker.invites')
        .where('room_id', 'in', [...roomIds])
        .executeTakeFirst();
      return Number(result.numDeletedRows);
    },
  };
}
