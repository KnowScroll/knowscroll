import { sql, type Kysely, type RawBuilder, type Transaction } from 'kysely';
import type { Database } from '../../../infrastructure/postgres/database.js';
import type { EnqueueInTransaction } from '../../../infrastructure/jobs/enqueue.js';
import { withTransaction } from '../../../infrastructure/postgres/personal-scope.js';
import type { PurgeRoomStore, PurgeStep, SweepDeletedRoomsStore } from '../application/purge-room.js';
import { purgeRoomQueue } from '../events.js';
import { ROOM_ROOT_KIND } from './postgres-rooms.js';

/** The discussions of the room. */
const discussionsOf = (roomId: string): RawBuilder<unknown> =>
  sql`(select discussion_id from rooms.discussions where room_id = ${roomId}::uuid)`;

/** The messages of the room's discussions. */
const messagesOf = (roomId: string): RawBuilder<unknown> =>
  sql`(select message.message_id from rooms.messages message
    join rooms.discussions discussion on discussion.discussion_id = message.discussion_id
    where discussion.room_id = ${roomId}::uuid)`;

/** A table of rooms and the condition that picks the room's rows of it. */
interface Rows {
  readonly table: string;
  readonly where: RawBuilder<unknown>;
}

const rowsOf = (
  roomId: string,
): Readonly<Record<Exclude<PurgeStep, 'origins' | 'messages' | 'reel_requests'>, Rows>> => ({
  reactions: { table: 'rooms.message_reactions', where: sql`discussion_id in ${discussionsOf(roomId)}` },
  mentions: { table: 'rooms.message_mentions', where: sql`discussion_id in ${discussionsOf(roomId)}` },
  useful_marks: { table: 'rooms.message_useful', where: sql`message_id in ${messagesOf(roomId)}` },
  snippets: { table: 'rooms.message_snippets', where: sql`message_id in ${messagesOf(roomId)}` },
  post_votes: { table: 'rooms.post_votes', where: sql`discussion_id in ${discussionsOf(roomId)}` },
  discussion_reads: { table: 'rooms.discussion_reads', where: sql`discussion_id in ${discussionsOf(roomId)}` },
  debate_votes: { table: 'rooms.debate_votes', where: sql`discussion_id in ${discussionsOf(roomId)}` },
  debates: { table: 'rooms.debates', where: sql`discussion_id in ${discussionsOf(roomId)}` },
  typing_holds: { table: 'rooms.typing_holds', where: sql`discussion_id in ${discussionsOf(roomId)}` },
  memory: { table: 'rooms.room_memory', where: sql`room_id = ${roomId}::uuid` },
  turns: { table: 'rooms.ai_turns', where: sql`room_id = ${roomId}::uuid` },
  discussions: { table: 'rooms.discussions', where: sql`room_id = ${roomId}::uuid` },
  constellation_votes: { table: 'rooms.constellation_votes', where: sql`room_id = ${roomId}::uuid` },
  constellations: { table: 'rooms.constellations', where: sql`room_id = ${roomId}::uuid` },
  stars: { table: 'rooms.stars', where: sql`room_id = ${roomId}::uuid` },
  summaries: { table: 'rooms.summaries', where: sql`room_id = ${roomId}::uuid` },
  read_positions: { table: 'rooms.read_positions', where: sql`room_id = ${roomId}::uuid` },
  presence: { table: 'rooms.room_presence', where: sql`room_id = ${roomId}::uuid` },
  cast: { table: 'rooms.room_cast', where: sql`room_id = ${roomId}::uuid` },
  looks: { table: 'rooms.room_identity', where: sql`room_id = ${roomId}::uuid` },
  watch_viewers: {
    table: 'rooms.watch_viewers',
    where: sql`session_id in (select session_id from rooms.watch_sessions where room_id = ${roomId}::uuid)`,
  },
  watch_sessions: { table: 'rooms.watch_sessions', where: sql`room_id = ${roomId}::uuid` },
  members: { table: 'rooms.members', where: sql`room_id = ${roomId}::uuid` },
  invitations: { table: 'rooms.invitations', where: sql`room_id = ${roomId}::uuid` },
  links: { table: 'rooms.invite_links', where: sql`room_id = ${roomId}::uuid` },
  // The room's own commands, kept as receipts of the room (`ROOM_ROOT_KIND`). They name an account and a command, never a word.
  receipts: {
    table: 'receipts.shared_commands',
    where: sql`scope_kind = ${ROOM_ROOT_KIND} and scope_id = ${roomId}::uuid`,
  },
});

/** Deletes up to `limit` rows by physical address, skipping rows another transaction holds. */
const deleteBatch = (trx: Transaction<Database>, rows: Rows, limit: number) =>
  sql`delete from ${sql.table(rows.table)}
    where ctid in (select ctid from ${sql.table(rows.table)} where ${rows.where} limit ${limit} for update skip locked)`.execute(
    trx,
  );

const countOf = (result: { readonly numAffectedRows?: bigint | undefined }): number =>
  Number(result.numAffectedRows ?? 0);

/**
 * The statements that delete a deleted room's rows (migration 0062 on, 0144). Each runs in its own short transaction, so a large room is
 * many small statements and no long lock, and the order the steps are asked in (`PURGE_STEPS`) is the order the foreign keys need.
 * It knows no person: it is the room's own data it removes.
 */
export const purgeRoomStore = (db: Kysely<Database>): PurgeRoomStore => ({
  async stateOf(roomId) {
    const row = await db.selectFrom('rooms.rooms').select('status').where('room_id', '=', roomId).executeTakeFirst();
    return row === undefined ? 'gone' : row.status === 'deleted' ? 'deleted' : 'live';
  },

  removeBatch(roomId, step, limit) {
    return withTransaction(db, 'rooms.purge-room', async (trx) => {
      await sql`select set_config('statement_timeout', '30000ms', true), set_config('lock_timeout', '2000ms', true)`.execute(
        trx,
      );
      if (step === 'origins')
        // A topic started from a message names it; both go, and the topic's own title is no longer one made from that message.
        return countOf(
          await sql`update rooms.discussions set origin_message_id = null, title_derived = false
            where ctid in (select ctid from rooms.discussions
              where room_id = ${roomId}::uuid and origin_message_id is not null limit ${limit} for update skip locked)`.execute(
            trx,
          ),
        );
      if (step === 'reel_requests') {
        // A request whose attempt is still open is not deleted: cutroom-v2 has the job, it is paid for and counts against the day's limits,
        // and the feed settles the request when the attempt closes (the Reel goes to the library, no card is posted). It only loses the room.
        const open = sql`state in ('queued', 'making') and attempt_id is not null`;
        const deleted = countOf(
          await sql`delete from rooms.reel_requests
            where ctid in (select ctid from rooms.reel_requests
              where room_id = ${roomId}::uuid and not (${open}) limit ${limit} for update skip locked)`.execute(trx),
        );
        const unlinked = countOf(
          await sql`update rooms.reel_requests set room_id = null, discussion_id = null, message_id = null
            where ctid in (select ctid from rooms.reel_requests
              where room_id = ${roomId}::uuid and ${open} limit ${limit} for update skip locked)`.execute(trx),
        );
        return deleted + unlinked;
      }
      if (step === 'messages')
        // Newest first: a reply names an earlier message of its discussion, so no message goes while a later one still names it.
        return countOf(
          await sql`delete from rooms.messages
            where (discussion_id, sequence) in (
              select discussion_id, sequence from rooms.messages
              where discussion_id in ${discussionsOf(roomId)}
              order by sequence desc limit ${limit} for update skip locked)`.execute(trx),
        );
      return countOf(await deleteBatch(trx, rowsOf(roomId)[step], limit));
    });
  },

  async removeRoom(roomId) {
    return withTransaction(db, 'rooms.purge-room', async (trx) => {
      const result = await sql`delete from rooms.rooms where room_id = ${roomId}::uuid and status = 'deleted'`.execute(
        trx,
      );
      return countOf(result) > 0;
    });
  },
});

/** A deleted room as the sweep reads it: its ID and when it was deleted, which is its creation for a room deleted before 0144 recorded it. */
interface DeletedRoomRow {
  readonly room_id: string;
  readonly deleted_at: string;
}

/**
 * Finds the deleted rooms that still have a row, the longest-deleted first, and queues a purge for each in the same transaction. It
 * starts after the room the last run ended with and goes round to the start when it runs out, so the rooms that cannot be purged do not
 * keep the ones behind them from being reached. The index `rooms_deleted_by_age` serves both reads.
 */
export const sweepDeletedRoomsStore = (deps: {
  readonly db: Kysely<Database>;
  readonly enqueueInTransaction: EnqueueInTransaction;
}): SweepDeletedRoomsStore => ({
  handOver: (limit, after) =>
    withTransaction(deps.db, 'rooms.sweep-deleted-rooms', async (trx) => {
      await sql`select set_config('statement_timeout', '5000ms', true), set_config('lock_timeout', '250ms', true)`.execute(
        trx,
      );
      const age = sql`coalesce(deleted_at, created_at)`;
      const mark = after === undefined ? undefined : sql`(${after.deletedAt}::timestamptz, ${after.roomId}::uuid)`;
      const rooms: DeletedRoomRow[] = [];
      if (mark !== undefined) {
        const later = await sql<DeletedRoomRow>`
          select room_id, ${age}::text as deleted_at from rooms.rooms
          where status = 'deleted' and (${age}, room_id) > ${mark}
          order by ${age}, room_id limit ${limit} for update skip locked`.execute(trx);
        rooms.push(...later.rows);
      }
      if (rooms.length < limit) {
        const rest = await sql<DeletedRoomRow>`
          select room_id, ${age}::text as deleted_at from rooms.rooms
          where status = 'deleted' ${mark === undefined ? sql`` : sql`and (${age}, room_id) <= ${mark}`}
          order by ${age}, room_id limit ${limit - rooms.length} for update skip locked`.execute(trx);
        rooms.push(...rest.rows);
      }
      for (const { room_id: roomId } of rooms) await deps.enqueueInTransaction(trx, purgeRoomQueue, { v: 1, roomId });
      const last = rooms.at(-1);
      return {
        count: rooms.length,
        last: last === undefined ? undefined : { deletedAt: last.deleted_at, roomId: last.room_id },
      };
    }),
});
