import { sql } from 'kysely';
import type { EnqueueJob } from '../../../infrastructure/jobs/index.js';
import {
  enterSharedRoot,
  sharedTransactionOf,
  transactionOf,
} from '../../../infrastructure/postgres/personal-scope.js';
import type { Notices, NewNotice } from '../../notices/public.js';
import type { ReadBlockersAmong } from '../../social/public.js';
import { kitToShow } from '../application/kit.js';
import { scheduleSceneLook } from '../application/residents/cast-schedule.js';
import { seatsLeft } from '../domain/engine-lifecycle.js';
import { RULES } from '../domain/kinds.js';
import { defaultAiLevel } from '../domain/membership.js';
import { inhabitantsOf } from '../application/view.js';
import type { EngineRoomCard, EngineRooms } from '../application/engine-rooms.js';
import { castMemberOf, type CastColumns } from './columns.js';
import { CAST_JSON, FACE_JSON, ROOM_ROOT_KIND, roomStore } from './postgres-rooms.js';
import { enqueueSceneDue } from './scene-due-enqueue.js';

export interface EngineRoomsDeps {
  /** Residents live in this world (`KS_REASONING_ROOM_ENABLED`): off queues no welcome. */
  readonly residentsEnabled: boolean;
  /** Queues the look at the welcome. */
  readonly enqueue?: EnqueueJob;
  /** Leaves `member_joined` notices. */
  readonly notices?: Notices;
  /** Which of some accounts blocked the person who joined: they are not told. */
  readonly readBlockers?: ReadBlockersAmong;
}

/** The engine rooms' scope-level operations over PostgreSQL (migrations 0062, 0142 and 0148). */
export function engineRooms(deps: EngineRoomsDeps): EngineRooms {
  return {
    async cards(scope, roomIds) {
      if (roomIds.length === 0) return new Map();
      const rows = await sql<{
        room_id: string;
        status: string;
        name: string;
        description: string;
        topic_kind: string;
        topic_id: string;
        members: string[];
        residents: CastColumns[];
        face: { kit: unknown };
      }>`
        select room.room_id, room.status, room.name, room.description, room.topic_kind, room.topic_id,
          coalesce((select array_agg(member.account_id::text order by member.joined_at, member.account_id)
            from rooms.members member where member.room_id = room.room_id and member.ended_at is null), '{}') as members,
          ${CAST_JSON} as residents, ${FACE_JSON} as face
        from rooms.rooms room
        where room.room_id = any(${[...roomIds]}::uuid[]) and room.kind = 'engine' and room.status in ('forming', 'open')
          and room.topic_kind in ('planet', 'system') and room.topic_id is not null`.execute(transactionOf(scope));
      return new Map(
        rows.rows.map((row): [string, EngineRoomCard] => [
          row.room_id,
          {
            roomId: row.room_id,
            status: row.status === 'forming' ? 'forming' : 'open',
            name: row.name,
            description: row.description,
            topic: { kind: row.topic_kind === 'planet' ? 'planet' : 'system', id: row.topic_id },
            kit: kitToShow(row.face.kit, row.room_id),
            residents: inhabitantsOf(row.residents.map(castMemberOf)),
            members: row.members.length,
            memberAccountIds: row.members,
            full: seatsLeft({ members: row.members.length, maxMembers: RULES.engine.maxMembers }) <= 0,
          },
        ]),
      );
    },

    async admit(scope, { roomId, accountIds, open, now }) {
      const shared = await enterSharedRoot(scope, {
        kind: ROOM_ROOT_KIND,
        id: roomId,
        lock: async (trx) =>
          (await trx
            .selectFrom('rooms.rooms')
            .select('room_id')
            .where('room_id', '=', roomId)
            .where('kind', '=', 'engine')
            .where('status', 'in', ['forming', 'open'])
            .forUpdate()
            .executeTakeFirst()) !== undefined,
      });
      if (shared === undefined) return { kind: 'unavailable' };
      const lock = { shared, roomId };
      const trx = sharedTransactionOf(shared);
      const room = await trx
        .selectFrom('rooms.rooms')
        .select(['status', 'kind'])
        .where('room_id', '=', roomId)
        .executeTakeFirstOrThrow();
      const forming = room.status === 'forming';
      if (forming && !open) return { kind: 'unavailable' };
      if (forming)
        await trx
          .updateTable('rooms.rooms')
          .set({ status: 'open', opened_at: now })
          .where('room_id', '=', roomId)
          .execute();
      const earlier = await trx
        .selectFrom('rooms.members')
        .select(['account_id', 'ended_at'])
        .where('room_id', '=', roomId)
        .where('account_id', 'in', [...accountIds])
        .execute();
      // A member already, or one who left or was removed: never added again.
      const skip = new Set(earlier.map((row) => row.account_id));
      let seats = seatsLeft({ members: await roomStore.memberTotal(lock), maxMembers: RULES.engine.maxMembers });
      const joined: string[] = [];
      for (const accountId of accountIds) {
        if (skip.has(accountId) || seats <= 0) continue;
        await roomStore.join(lock, accountId, defaultAiLevel('engine'), now);
        seats -= 1;
        joined.push(accountId);
      }
      // People who were here already hear that someone came, when they asked to hear of everything; the people who opened it came together.
      if (!forming && joined.length > 0 && deps.notices !== undefined) {
        const here = (await roomStore.currentMembers(lock)).map((member) => member.accountId);
        for (const newcomer of joined) {
          const others = here.filter((accountId) => !joined.includes(accountId));
          const settings = await roomStore.notifyAmong(lock, others);
          const listening = others.filter((accountId) => settings.get(accountId) === 'all');
          if (listening.length === 0) continue;
          const blocked =
            deps.readBlockers === undefined ? new Set<string>() : await deps.readBlockers(scope, newcomer, listening);
          const notices: NewNotice[] = listening
            .filter((accountId) => !blocked.has(accountId))
            .map((accountId) => ({
              accountId,
              kind: 'member_joined',
              roomId,
              actor: { kind: 'person', accountId: newcomer },
            }));
          if (notices.length > 0) await deps.notices.record(scope, notices, now);
        }
      }
      await roomStore.announce(lock, now);
      // The first person who comes in is welcomed without waiting for a beat of their own.
      if (forming) {
        const cast = await trx
          .selectFrom('rooms.room_cast')
          .select('resident_id')
          .where('room_id', '=', roomId)
          .execute();
        await scheduleSceneLook(
          {
            residentsEnabled: deps.residentsEnabled,
            enqueueSceneDue: (inScope, job) => enqueueSceneDue(deps.enqueue, inScope, job),
          },
          scope,
          { roomId, kind: 'engine', status: 'open', cast },
          now,
        );
      }
      return { kind: 'admitted', opened: forming, joined };
    },
  };
}
