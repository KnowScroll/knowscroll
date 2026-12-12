import { sql, type Kysely, type Transaction } from 'kysely';
import type { Database } from '../../../infrastructure/postgres/database.js';
import { allowanceWindowStart } from '../domain/residents/allowance.js';

/** What a room has earned and spent in its allowance window (`domain/residents/allowance.ts`), as three counts. */
export interface AllowanceCounts {
  readonly humanMessagesToday: number;
  readonly presentPersonMsToday: number;
  readonly spentToday: number;
}

/**
 * The three counts of the room's allowance window, the UTC day of `now`, read in the caller's transaction (under the room lock, so
 * they are exact). Human messages: written by a person, not removed, not a topic's card. Present-person time: the room's row of
 * `rooms.room_presence_time` for today (a row of another day counts for nothing). Spent: unprompted turns that cost a call (a scene
 * line, a reply, a find, a welcome); an ask is never spent here, a refused turn is not a turn, and a turn that failed before it reached
 * the provider was handed back. A memory refresh is housekeeping, not a turn, so it spends nothing. The lines a running scene has planned
 * and not yet said count as spent (`reservedLinesSince`): a find decided meanwhile must not spend what the scene is going to need.
 */
export async function allowanceCounts(
  trx: Kysely<Database> | Transaction<Database>,
  roomId: string,
  now: Date,
): Promise<AllowanceCounts> {
  const dayStart = allowanceWindowStart(now);
  const day = dayStart.toISOString().slice(0, 10);
  const row = await sql<{ humans: string; present_ms: string | null; spent: string }>`
    select
      (select count(*) from rooms.messages message
        join rooms.discussions discussion on discussion.discussion_id = message.discussion_id
        where discussion.room_id = ${roomId}::uuid and message.author_kind = 'person' and message.author_account_id is not null
          and message.hidden_at is null and message.topic_discussion_id is null and message.recorded_at >= ${dayStart}) as humans,
      (select presence.present_ms from rooms.room_presence_time presence
        where presence.room_id = ${roomId}::uuid and presence.day = ${day}::date) as present_ms,
      (select count(*) from rooms.ai_turns turn
        where turn.room_id = ${roomId}::uuid and turn.trigger not in ('asked', 'memory_refresh') and turn.state <> 'refused'
          and (turn.state <> 'failed' or turn.dispatched) and turn.created_at >= ${dayStart}) as spent`.execute(trx);
  const reserved = await reservedLinesSince(trx, roomId, dayStart);
  const counts = row.rows[0];
  return {
    humanMessagesToday: Number(counts?.humans ?? 0),
    presentPersonMsToday: Number(counts?.present_ms ?? 0),
    spentToday: Number(counts?.spent ?? 0) + reserved,
  };
}

/**
 * The lines the room's scenes have planned and not yet said, among the scenes begun at or after `since`: held back from the allowance
 * and the hourly ceiling until they are said or the scene stops (`rooms.ai_turns.scene_reserved`, migration 0145). A refused scene holds
 * nothing, and a scene that ended, failed or was lost holds nothing any more.
 */
export async function reservedLinesSince(
  trx: Kysely<Database> | Transaction<Database>,
  roomId: string,
  since: Date,
): Promise<number> {
  const row = await sql<{ reserved: string }>`
    select coalesce(sum(turn.scene_reserved), 0) as reserved from rooms.ai_turns turn
    where turn.room_id = ${roomId}::uuid and turn.scene_line = 1 and turn.scene_reserved > 0 and turn.state <> 'refused'
      and turn.created_at >= ${since}`.execute(trx);
  return Number(row.rows[0]?.reserved ?? 0);
}

/**
 * Whether residents wait for a person: the newest scene line of the room is later than the newest message a person wrote (and
 * a room nobody has written in has a scene's line later than nothing). One rule for the router, the scenes and the finds.
 */
export async function afterSceneOf(trx: Kysely<Database> | Transaction<Database>, roomId: string): Promise<boolean> {
  const row = await sql<{ after_scene: boolean }>`
    select coalesce(
      (select max(message.recorded_at) from rooms.messages message
         join rooms.discussions discussion on discussion.discussion_id = message.discussion_id
         where discussion.room_id = ${roomId}::uuid and message.trigger = 'scene' and message.hidden_at is null)
      > coalesce(
        (select max(message.recorded_at) from rooms.messages message
           join rooms.discussions discussion on discussion.discussion_id = message.discussion_id
           where discussion.room_id = ${roomId}::uuid and message.author_kind = 'person'
             and message.author_account_id is not null and message.hidden_at is null and message.topic_discussion_id is null),
        '-infinity'::timestamptz),
      false) as after_scene`.execute(trx);
  return row.rows[0]?.after_scene === true;
}

/** Whether the room reasoning scope ran out of budget on the UTC day of `now`: residents rest everywhere until it is over. */
export async function scopeSpentOn(trx: Kysely<Database> | Transaction<Database>, now: Date): Promise<boolean> {
  const day = allowanceWindowStart(now).toISOString().slice(0, 10);
  const row = await sql<{
    spent: boolean;
  }>`select exists (select 1 from rooms.residents_rest where day = ${day}::date) as spent`.execute(trx);
  return row.rows[0]?.spent === true;
}

const WEEK_DAYS = 7;

/** Notes that the room reasoning scope ran out of budget on the UTC day of `now` (once for the day), and forgets the days of more than a week ago. */
export async function noteScopeSpentOn(trx: Kysely<Database> | Transaction<Database>, now: Date): Promise<void> {
  const day = allowanceWindowStart(now).toISOString().slice(0, 10);
  await sql`insert into rooms.residents_rest (day, noted_at) values (${day}::date, ${now}) on conflict (day) do nothing`.execute(
    trx,
  );
  await sql`delete from rooms.residents_rest where day < (${day}::date - ${WEEK_DAYS}::int)`.execute(trx);
}
