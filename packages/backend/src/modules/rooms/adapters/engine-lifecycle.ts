import { sql, type Kysely, type Transaction } from 'kysely';
import type { EnqueueInTransaction } from '../../../infrastructure/jobs/enqueue.js';
import { notifyRoomChanged } from '../../../infrastructure/notices/index.js';
import { uuidv7 } from '../../../infrastructure/ids/index.js';
import type { Database } from '../../../infrastructure/postgres/database.js';
import { withTransaction } from '../../../infrastructure/postgres/personal-scope.js';
import { deleteRestedDue, restDue } from '../domain/engine-lifecycle.js';
import { RULES } from '../domain/kinds.js';
import { purgeRoomQueue } from '../events.js';
import { insertKit } from './postgres-rooms.js';
import type { EngineLifecycle, LivingEngineRoom, OpenEngineRoom } from '../application/engine-rooms.js';
import { ensureGeneral } from './general.js';

const SLUG = (roomId: string) => `engine-${roomId.replaceAll('-', '')}`;
const DELETE_BATCH = 200;
const RESTART_BATCH = 1_000;

/** Marks one room deleted, queues its purge, and hints open devices. The caller holds the row lock. */
async function markDeleted(
  trx: Transaction<Database>,
  roomId: string,
  now: Date,
  enqueue: EnqueueInTransaction | undefined,
): Promise<void> {
  await sql`update rooms.rooms set status = 'deleted', deleted_at = coalesce(deleted_at, ${now}), rested_at = null
    where room_id = ${roomId}::uuid`.execute(trx);
  if (enqueue !== undefined) await enqueue(trx, purgeRoomQueue, { v: 1, roomId });
}

/** Leaves the hidden rooms out by ID, whatever their clocks say. */
const notHidden = (hidden: ReadonlySet<string>) => sql`room_id <> all(${[...hidden]}::uuid[])`;

/** The engine lifecycle over PostgreSQL (migrations 0062, 0143 and 0149). `enqueueInTransaction` queues a purge with the delete. */
export function engineLifecycle(deps: {
  readonly db: Kysely<Database>;
  readonly enqueueInTransaction?: EnqueueInTransaction;
}): EngineLifecycle {
  const { db } = deps;
  const guarded = (trx: Transaction<Database>) =>
    sql`select set_config('statement_timeout', '10000ms', true), set_config('lock_timeout', '2000ms', true)`.execute(
      trx,
    );
  return {
    createForming: (room) =>
      withTransaction(db, 'rooms.engine-create', async (trx) => {
        await guarded(trx);
        const inserted = await trx
          .insertInto('rooms.rooms')
          .values({
            room_id: room.roomId,
            slug: SLUG(room.roomId),
            name: room.name,
            description: room.description,
            kind: 'engine',
            topic_kind: room.topic.kind,
            topic_id: room.topic.id,
            maker_account_id: null,
            status: 'forming',
            made_for: room.madeFor,
            created_at: room.now,
          })
          .onConflict((conflict) => conflict.column('room_id').doNothing())
          .returning('room_id')
          .executeTakeFirst();
        if (inserted === undefined) return 'exists';
        await ensureGeneral(trx, room.roomId, room.now);
        await insertKit(trx, room.roomId, room.kit, room.now);
        await trx
          .insertInto('rooms.room_cast')
          .values(
            room.cast.map((member, index) => ({
              room_id: room.roomId,
              resident_id: member.residentId,
              role: member.role,
              name: member.name,
              voice: member.voice,
              interests: [...member.interests],
              colour: member.colour,
              position: index + 1,
              written_by: 'room_writer',
              written_at: room.now,
            })),
          )
          .execute();
        return 'created';
      }),

    async find(roomId) {
      const row = await db
        .selectFrom('rooms.rooms')
        .select('status')
        .where('room_id', '=', roomId)
        .where('kind', '=', 'engine')
        .executeTakeFirst();
      if (row === undefined) return undefined;
      return row.status === 'forming' ? 'forming' : row.status === 'open' ? 'open' : 'over';
    },

    deleteForming: (roomId, now) =>
      withTransaction(db, 'rooms.engine-delete-forming', async (trx) => {
        await guarded(trx);
        const locked = await sql<{ room_id: string }>`
          select room_id from rooms.rooms where room_id = ${roomId}::uuid and kind = 'engine' and status = 'forming'
          for update`.execute(trx);
        if (locked.rows.length === 0) return 'not_forming';
        await markDeleted(trx, roomId, now, deps.enqueueInTransaction);
        return 'deleted';
      }),

    deleteStaleForming: ({ createdBefore, now, hidden }) =>
      withTransaction(db, 'rooms.engine-delete-stale', async (trx) => {
        await guarded(trx);
        const stale = await sql<{ room_id: string }>`
          select room_id from rooms.rooms
          where kind = 'engine' and status = 'forming' and created_at < ${createdBefore} and ${notHidden(hidden)}
          order by created_at, room_id limit ${DELETE_BATCH} for update skip locked`.execute(trx);
        for (const { room_id: roomId } of stale.rows) await markDeleted(trx, roomId, now, deps.enqueueInTransaction);
        return stale.rows.map((row) => row.room_id);
      }),

    async living() {
      const rows = await sql<{ room_id: string; status: LivingEngineRoom['status']; members: string[] }>`
        select room.room_id, room.status,
          array(select member.account_id::text from rooms.members member
            where member.room_id = room.room_id and member.ended_at is null) as members
        from rooms.rooms room
        where room.kind = 'engine' and room.status in ('forming', 'open', 'resting')`.execute(db);
      return rows.rows.map((row) => ({ roomId: row.room_id, status: row.status, memberAccountIds: row.members }));
    },

    async restartClocks(roomIds, now) {
      for (let at = 0; at < roomIds.length; at += RESTART_BATCH)
        await withTransaction(db, 'rooms.engine-restart-clocks', async (trx) => {
          await guarded(trx);
          await sql`
            with free as (
              select room_id from rooms.rooms
              where room_id = any(${roomIds.slice(at, at + RESTART_BATCH)}::uuid[]) and kind = 'engine'
              for no key update skip locked)
            update rooms.rooms room set
              created_at = case when room.status = 'forming' then ${now} else room.created_at end,
              opened_at = case when room.status = 'open' then ${now} else room.opened_at end,
              rested_at = case when room.status = 'resting' then ${now} else room.rested_at end
            from free where room.room_id = free.room_id`.execute(trx);
        });
    },

    restQuiet: ({ now, hidden }) =>
      withTransaction(db, 'rooms.engine-rest', async (trx) => {
        await guarded(trx);
        const days = RULES.engine.restAfterDays;
        if (days === null) return [];
        // Only rooms that opened at least that long ago can be quiet enough; the rule then judges each by its last message.
        const candidates = await sql<{
          room_id: string;
          opened_at: Date | string | null;
          last_at: Date | string | null;
        }>`
          select room.room_id, coalesce(room.opened_at, room.created_at) as opened_at,
            (select max(message.recorded_at)
              from rooms.messages message join rooms.discussions discussion on discussion.discussion_id = message.discussion_id
              where discussion.room_id = room.room_id and message.author_kind = 'person' and message.hidden_at is null) as last_at
          from rooms.rooms room
          where room.kind = 'engine' and room.status = 'open'
            and coalesce(room.opened_at, room.created_at) <= ${new Date(now.getTime() - days * 86_400_000)}
            and room.${notHidden(hidden)}
          order by room.room_id limit ${DELETE_BATCH} for update of room skip locked`.execute(trx);
        const rested: string[] = [];
        for (const row of candidates.rows) {
          if (
            !restDue({
              openedAt: new Date(row.opened_at ?? now),
              lastPersonMessageAt: row.last_at === null ? undefined : new Date(row.last_at),
              now,
              restAfterDays: days,
            })
          )
            continue;
          await sql`update rooms.rooms set status = 'resting', rested_at = ${now} where room_id = ${row.room_id}::uuid`.execute(
            trx,
          );
          await notifyRoomChanged(trx, { roomId: row.room_id, revision: now.getTime(), eventId: uuidv7() });
          rested.push(row.room_id);
        }
        return rested;
      }),

    deleteRested: ({ now, deleteAfterDays, hidden }) =>
      withTransaction(db, 'rooms.engine-delete-rested', async (trx) => {
        await guarded(trx);
        const resting = await sql<{ room_id: string; rested_at: Date | string }>`
          select room_id, rested_at from rooms.rooms
          where kind = 'engine' and status = 'resting' and rested_at is not null
            and rested_at <= ${new Date(now.getTime() - deleteAfterDays * 86_400_000)} and ${notHidden(hidden)}
          order by rested_at, room_id limit ${DELETE_BATCH} for update skip locked`.execute(trx);
        const gone: string[] = [];
        for (const row of resting.rows) {
          if (!deleteRestedDue({ restedAt: new Date(row.rested_at), now, deleteAfterDays })) continue;
          await markDeleted(trx, row.room_id, now, deps.enqueueInTransaction);
          gone.push(row.room_id);
        }
        return gone;
      }),

    async openRoomsBelow({ fewerThan, limit, hidden }) {
      const rows = await sql<{ room_id: string; topic_kind: string; topic_id: string; members: string[] }>`
        select room.room_id, room.topic_kind, room.topic_id,
          coalesce(array_agg(member.account_id::text order by member.joined_at, member.account_id)
            filter (where member.account_id is not null), '{}') as members
        from rooms.rooms room
        left join rooms.members member on member.room_id = room.room_id and member.ended_at is null
        where room.kind = 'engine' and room.status = 'open' and room.topic_kind in ('planet', 'system')
          and room.${notHidden(hidden)}
        group by room.room_id, room.topic_kind, room.topic_id, room.created_at
        having count(member.account_id) < ${fewerThan}
        order by room.created_at, room.room_id limit ${limit}`.execute(db);
      return rows.rows.map((row): OpenEngineRoom => ({
        roomId: row.room_id,
        topic: { kind: row.topic_kind === 'planet' ? 'planet' : 'system', id: row.topic_id },
        memberAccountIds: row.members,
      }));
    },
  };
}
