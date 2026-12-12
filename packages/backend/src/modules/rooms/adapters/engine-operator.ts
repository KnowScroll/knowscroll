import { sql, type Kysely } from 'kysely';
import { uuidv7 } from '../../../infrastructure/ids/index.js';
import { notifyRoomChanged } from '../../../infrastructure/notices/index.js';
import type { Database } from '../../../infrastructure/postgres/database.js';
import { withTransaction } from '../../../infrastructure/postgres/personal-scope.js';
import { staleMemoryOf } from './postgres-feed.js';

/**
 * The operator's three controls over an engine room (v6 5.2): engine rooms have no moderator, so the reports on their messages reach
 * the operator, who may hide a message, remove a person or close the room. Each runs in one transaction under the room's row lock, does
 * nothing for a room that is not an engine room (a private room has its maker, a library room its moderator) or is deleted, and
 * answers a word, never a person or a message. The command layer records who ran it.
 */
export type EngineOperatorOutcome<Done extends string> = Done | 'unknown_room' | 'nothing_to_do';

const guarded = (trx: Parameters<Parameters<typeof withTransaction>[2]>[0]) =>
  sql`select set_config('statement_timeout', '10000ms', true), set_config('lock_timeout', '2000ms', true)`.execute(trx);

/** Locks one engine room that is not deleted; false when there is none. */
async function lockEngineRoom(
  trx: Parameters<Parameters<typeof withTransaction>[2]>[0],
  roomId: string,
): Promise<boolean> {
  const row = await sql<{ room_id: string }>`
    select room_id from rooms.rooms where room_id = ${roomId}::uuid and kind = 'engine' and status not in ('deleted', 'forming')
    for update`.execute(trx);
  return row.rows.length > 0;
}

export function engineOperator(db: Kysely<Database>) {
  return {
    /** Hides one message of the room: members see it as removed (as a moderator's hide does) and what read it is made stale. */
    hideMessage: (input: { readonly roomId: string; readonly messageId: string; readonly now: Date }) =>
      withTransaction(db, 'rooms.operator-hide', async (trx): Promise<EngineOperatorOutcome<'hidden'>> => {
        await guarded(trx);
        if (!(await lockEngineRoom(trx, input.roomId))) return 'unknown_room';
        const found = await sql<{
          discussion_id: string;
          hidden_at: Date | null;
          recorded_at: Date | string;
          has_words: boolean;
          by_person: boolean;
        }>`
          select message.discussion_id, message.hidden_at, message.recorded_at, message.body_text is not null as has_words,
            message.author_account_id is not null as by_person
          from rooms.messages message join rooms.discussions discussion on discussion.discussion_id = message.discussion_id
          where discussion.room_id = ${input.roomId}::uuid and message.message_id = ${input.messageId}::uuid`.execute(
          trx,
        );
        const message = found.rows[0];
        if (message === undefined) return 'nothing_to_do';
        if (message.hidden_at !== null) return 'nothing_to_do';
        const bumped = await sql<{ last_change_sequence: string }>`
          update rooms.discussions set last_change_sequence = last_change_sequence + 1
          where discussion_id = ${message.discussion_id}::uuid and room_id = ${input.roomId}::uuid
          returning last_change_sequence`.execute(trx);
        await sql`update rooms.messages set hidden_at = ${input.now}, change_sequence = ${bumped.rows[0]!.last_change_sequence}
          where discussion_id = ${message.discussion_id}::uuid and message_id = ${input.messageId}::uuid`.execute(trx);
        const recordedAt = new Date(message.recorded_at);
        // As a moderator's hide: a summary that read the message may carry its words, and so may the room's memory.
        await sql`update rooms.summaries set state = 'stale', body = null, settled_at = coalesce(settled_at, now())
          where room_id = ${input.roomId}::uuid and state in ('queued', 'ready')
            and covers_from < ${recordedAt} and covers_through >= ${recordedAt}`.execute(trx);
        if (message.by_person && message.has_words)
          await staleMemoryOf({ coveringAt: recordedAt }, input.roomId).execute(trx);
        await notifyRoomChanged(trx, { roomId: input.roomId, revision: input.now.getTime(), eventId: uuidv7() });
        return 'hidden';
      }),

    /** Removes a person from the room: they read nothing more and are never matched with it again. Their messages stay. */
    removePerson: (input: { readonly roomId: string; readonly accountId: string; readonly now: Date }) =>
      withTransaction(db, 'rooms.operator-remove', async (trx): Promise<EngineOperatorOutcome<'removed'>> => {
        await guarded(trx);
        if (!(await lockEngineRoom(trx, input.roomId))) return 'unknown_room';
        const ended = await sql`update rooms.members set ended_at = ${input.now}, ended_by = 'removed', role = 'member'
          where room_id = ${input.roomId}::uuid and account_id = ${input.accountId}::uuid and ended_at is null`.execute(
          trx,
        );
        if (Number(ended.numAffectedRows ?? 0) === 0) return 'nothing_to_do';
        // What `sendOut` forgets for a member who leaves: their lease, their place, their read marks, votes and Watch seat.
        const room = sql`${input.roomId}::uuid`;
        const person = sql`${input.accountId}::uuid`;
        const ownDiscussions = sql`(select discussion_id from rooms.discussions where room_id = ${room})`;
        await sql`delete from rooms.room_presence where room_id = ${room} and account_id = ${person}`.execute(trx);
        await sql`delete from rooms.read_positions where room_id = ${room} and account_id = ${person}`.execute(trx);
        await sql`delete from rooms.discussion_reads where account_id = ${person} and discussion_id in ${ownDiscussions}`.execute(
          trx,
        );
        await sql`delete from rooms.post_votes where account_id = ${person} and discussion_id in ${ownDiscussions}`.execute(
          trx,
        );
        await sql`delete from rooms.constellation_votes where room_id = ${room} and account_id = ${person}`.execute(
          trx,
        );
        await sql`delete from rooms.debate_votes where account_id = ${person} and discussion_id in ${ownDiscussions}`.execute(
          trx,
        );
        await sql`delete from rooms.watch_viewers where account_id = ${person}
          and session_id in (select session_id from rooms.watch_sessions where room_id = ${room})`.execute(trx);
        await sql`update rooms.watch_sessions set started_by = null where room_id = ${room} and started_by = ${person}`.execute(
          trx,
        );
        await sql`update rooms.discussions set notify_answer = false, answer_noticed_at = null
          where room_id = ${room} and tag = 'question' and started_by_account_id = ${person}`.execute(trx);
        await sql`update rooms.invite_links set revoked_at = greatest(created_at, ${input.now})
          where room_id = ${room} and created_by_account_id = ${person} and revoked_at is null`.execute(trx);
        await notifyRoomChanged(trx, { roomId: input.roomId, revision: input.now.getTime(), eventId: uuidv7() });
        return 'removed';
      }),

    /** Closes the room: it stays readable, and nobody writes in it, joins it or is added to it again. A closed room is not one of a person's engine rooms. */
    closeRoom: (input: { readonly roomId: string; readonly now: Date }) =>
      withTransaction(db, 'rooms.operator-close', async (trx): Promise<EngineOperatorOutcome<'closed'>> => {
        await guarded(trx);
        if (!(await lockEngineRoom(trx, input.roomId))) return 'unknown_room';
        const closed = await sql`update rooms.rooms set status = 'closed', rested_at = null
          where room_id = ${input.roomId}::uuid and status in ('open', 'paused', 'resting')`.execute(trx);
        if (Number(closed.numAffectedRows ?? 0) === 0) return 'nothing_to_do';
        await notifyRoomChanged(trx, { roomId: input.roomId, revision: input.now.getTime(), eventId: uuidv7() });
        return 'closed';
      }),
  };
}
