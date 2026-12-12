import { sql } from 'kysely';
import { sharedTransactionOf } from '../../../infrastructure/postgres/personal-scope.js';
import type { CastStore } from '../application/ports.js';
import { afterSceneOf, noteScopeSpentOn, scopeSpentOn } from './allowance-counts.js';
import { residentIdOf } from './columns.js';

const HOUR_MS = 60 * 60 * 1000;

/**
 * What the router reads about a room that no other store holds (migrations 0062, 0069 and 0071). Every method is
 * one explicit query inside the room's lock; none decides anything.
 */
export const castStore: CastStore = {
  async listeners(lock) {
    const row = await sharedTransactionOf(lock.shared)
      .selectFrom('rooms.members')
      .select((builder) => builder.fn.countAll<string>().as('total'))
      .where('room_id', '=', lock.roomId)
      .where('ended_at', 'is', null)
      .where('ai_level', '<>', 'off')
      .executeTakeFirstOrThrow();
    return Number(row.total);
  },

  async activityAfter(lock, discussionId, sequence, authorAccountId) {
    // A tombstone (a deleted account's message) and a message a moderator removed are not an answer.
    const row = await sql<{ by_others: string; by_ai: string }>`
      select count(*) filter (where author_kind = 'person' and author_account_id is not null
          and author_account_id is distinct from ${authorAccountId}::uuid) as by_others,
        count(*) filter (where author_kind = 'ai') as by_ai
      from rooms.messages
      where discussion_id = ${discussionId}::uuid and sequence > ${sequence} and hidden_at is null`.execute(
      sharedTransactionOf(lock.shared),
    );
    return { byOthers: Number(row.rows[0]?.by_others ?? 0), byAi: Number(row.rows[0]?.by_ai ?? 0) };
  },

  async messagesBy(lock, accountId) {
    const row = await sql<{ total: string }>`
      select count(*) as total
      from rooms.messages message
      join rooms.discussions discussion on discussion.discussion_id = message.discussion_id
      where discussion.room_id = ${lock.roomId}::uuid and message.author_account_id = ${accountId}::uuid`.execute(
      sharedTransactionOf(lock.shared),
    );
    return Number(row.rows[0]?.total ?? 0);
  },

  async typingUntil(lock, discussionId, now) {
    const row = await sharedTransactionOf(lock.shared)
      .selectFrom('rooms.typing_holds')
      .select('held_until')
      .where('discussion_id', '=', discussionId)
      .where('held_until', '>', now)
      .executeTakeFirst();
    return row === undefined ? undefined : new Date(row.held_until);
  },

  async sceneFacts(lock, now) {
    const trx = sharedTransactionOf(lock.shared);
    // The newest scene that was paid for or is being: a refused one and one handed back before any call do not use up the quarter hour.
    const scene = await sql<{ at: Date | string | null }>`
      select max(created_at) as at from rooms.ai_turns
      where room_id = ${lock.roomId}::uuid and scene_line = 1 and trigger = 'scene'
        and state <> 'refused' and (state <> 'failed' or dispatched)`.execute(trx);
    const hour = await sql<{ resident_id: string; total: string }>`
      select resident_id, count(*) as total from rooms.ai_turns
      where room_id = ${lock.roomId}::uuid and trigger not in ('asked', 'memory_refresh') and resident_id is not null
        and state <> 'refused' and (state <> 'failed' or dispatched)
        and created_at >= ${new Date(now.getTime() - HOUR_MS)}
      group by resident_id`.execute(trx);
    const lastAt = scene.rows[0]?.at;
    return {
      lastSceneAt: lastAt === undefined || lastAt === null ? undefined : new Date(lastAt),
      afterScene: await afterSceneOf(trx, lock.roomId),
      residentLastHour: Object.fromEntries(hour.rows.map((row) => [residentIdOf(row.resident_id), Number(row.total)])),
    };
  },

  scopeSpent: (lock, now) => scopeSpentOn(sharedTransactionOf(lock.shared), now),

  noteScopeSpent: (lock, now) => noteScopeSpentOn(sharedTransactionOf(lock.shared), now),

  async askInCandidates(lock, since, limit) {
    const rows = await sql<{ account_id: string }>`
      select presence.account_id
      from rooms.room_presence presence
      join rooms.members member on member.room_id = presence.room_id and member.account_id = presence.account_id
      where presence.room_id = ${lock.roomId}::uuid and presence.last_seen_at > ${since}
        and member.ended_at is null and member.ai_level <> 'off'
      order by (
          select max(message.recorded_at) from rooms.messages message
            join rooms.discussions discussion on discussion.discussion_id = message.discussion_id
            where discussion.room_id = ${lock.roomId}::uuid and message.author_account_id = presence.account_id
              and message.hidden_at is null) asc nulls first,
        presence.account_id
      limit ${limit}`.execute(sharedTransactionOf(lock.shared));
    return rows.rows.map((row) => row.account_id);
  },
};
