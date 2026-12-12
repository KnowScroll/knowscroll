import { sql } from 'kysely';
import { transactionOf } from '../../../infrastructure/postgres/personal-scope.js';
import type { EngineStanding, ReadEngineStanding } from '../public.js';

/**
 * The person's standing among the engine rooms: one query over their own membership rows. A room that was deleted counts for
 * nothing (the matchmaker keeps what it must remember of a left topic in its own table), and a room the operator closed is no longer
 * one of the person's rooms (it is read-only, and nobody is added to it). The matchmaker asks it inside each person's own scope and
 * never reads another person's membership.
 */
export const readEngineStanding: ReadEngineStanding = async (scope, accountId): Promise<EngineStanding> => {
  const rows = await sql<{ topic_kind: string; topic_id: string; current: boolean; ended: boolean }>`
    select room.topic_kind, room.topic_id, (member.ended_at is null and room.status <> 'closed') as current,
      (member.ended_at is not null) as ended
    from rooms.members member
    join rooms.rooms room on room.room_id = member.room_id
    where member.account_id = ${accountId}::uuid and room.kind = 'engine' and room.status <> 'deleted'
      and room.topic_kind in ('planet', 'system') and room.topic_id is not null`.execute(transactionOf(scope));
  const topics = new Map<string, EngineStanding['topics'][number]>();
  const left = new Map<string, EngineStanding['left'][number]>();
  for (const row of rows.rows) {
    const kind = row.topic_kind === 'planet' ? 'planet' : 'system';
    topics.set(`${kind}:${row.topic_id}`, { kind, id: row.topic_id });
    if (row.ended) left.set(`${kind}:${row.topic_id}`, { kind, id: row.topic_id });
  }
  return {
    engineRooms: rows.rows.filter((row) => row.current).length,
    topics: [...topics.values()],
    left: [...left.values()],
  };
};
