import { sql, type Transaction } from 'kysely';
import { ROOM_KIT_VERSION } from '@knowscroll/contracts';
import type { Database } from '../../../infrastructure/postgres/database.js';
import { notifyRoomChanged } from '../../../infrastructure/notices/index.js';
import {
  completeSharedReceipt,
  findSharedReceipt,
  insertSharedReceipt,
  type CanonicalJson,
} from '../../../infrastructure/receipts/index.js';
import {
  enterSharedRoot,
  sharedTransactionOf,
  transactionOf,
} from '../../../infrastructure/postgres/personal-scope.js';
import type { MemberRow, RoomLock, RoomRow, RoomStore, Standing } from '../application/ports.js';
import { RULES } from '../domain/kinds.js';
import {
  aiLevelOf,
  castMemberOf,
  endedByOf,
  kindOf,
  notifyOf,
  roleOf,
  statusOf,
  topicKindOf,
  type CastColumns,
} from './columns.js';
import { ensureGeneral } from './seed.js';
import { uuidv7 } from '../../../infrastructure/ids/index.js';

/** The root kind of a room in the lock hierarchy and in shared receipts. */
export const ROOM_ROOT_KIND = 'rooms_room';

interface RoomColumns {
  room_id: string;
  name: string;
  description: string;
  guidelines: string | null;
  kind: string;
  topic_kind: string | null;
  topic_id: string | null;
  maker_account_id: string | null;
  invites_open: boolean;
  status: string;
  /** The room's cast as JSON, in the order it is shown (`CAST_JSON`). */
  residents: CastColumns[];
  /** The room's approved kit, null while none is approved (`FACE_JSON`). */
  face: { kit: unknown };
}

const ROOM_COLUMNS = [
  'room_id',
  'name',
  'description',
  'guidelines',
  'kind',
  'topic_kind',
  'topic_id',
  'maker_account_id',
  'invites_open',
  'status',
] as const;

/**
 * The room columns every list query selects, as one fragment, so the three lists read the same row. Rooms that were deleted are left
 * out by each query's own `where`.
 */
const ROOM_FIELDS = sql`room.room_id, room.name, room.description, room.guidelines, room.kind, room.topic_kind, room.topic_id,
  room.maker_account_id, room.invites_open, room.status`;

/** The room's cast as one JSON value for the query's `room` row (migration 0071: `rooms.room_cast`). */
export const CAST_JSON = sql<RoomColumns['residents']>`(
  select coalesce(json_agg(json_build_object('resident_id', resident.resident_id, 'role', resident.role, 'name', resident.name,
      'voice', resident.voice, 'interests', resident.interests, 'colour', resident.colour) order by resident.position), '[]'::json)
  from rooms.room_cast resident where resident.room_id = room.room_id)`;

/**
 * The room's face as one JSON value (migration 0079): its kit, which is the highest revision stored (a kit is current from the moment it
 * is written), if any. A room with none shows its default.
 */
export const FACE_JSON = sql<RoomColumns['face']>`(
  select json_build_object(
    'kit', (select identity.kit from rooms.room_identity identity
      where identity.room_id = room.room_id order by identity.revision desc limit 1)))`;

/**
 * A room row as the use cases read it; the row type stays inside this adapter. A kind without residents has no cast here, whatever
 * rows say, so nothing downstream can offer a resident of such a room.
 */
export const roomOf = (row: RoomColumns): RoomRow => {
  const kind = kindOf(row.kind);
  return {
    roomId: row.room_id,
    name: row.name,
    description: row.description,
    guidelines: row.guidelines,
    kind,
    topic:
      row.topic_kind === null || row.topic_id === null ? null : { kind: topicKindOf(row.topic_kind), id: row.topic_id },
    makerAccountId: row.maker_account_id,
    invitesOpen: row.invites_open,
    status: statusOf(row.status),
    cast: RULES[kind].residents ? row.residents.map(castMemberOf) : [],
    face: { kit: row.face.kit },
  };
};

interface MemberColumns {
  account_id: string;
  role: string;
  ended_by: string | null;
  ai_level: string;
  keep_out: boolean;
  notify: string;
  notice_seen_at: Date | string | null;
  joined_at: Date | string;
}

const MEMBER_COLUMNS = [
  'account_id',
  'role',
  'ended_by',
  'ai_level',
  'keep_out',
  'notify',
  'notice_seen_at',
  'joined_at',
] as const;

const memberOf = (row: MemberColumns): MemberRow => ({
  accountId: row.account_id,
  role: roleOf(row.role),
  endedBy: row.ended_by === null ? null : endedByOf(row.ended_by),
  aiLevel: aiLevelOf(row.ai_level),
  keepOut: row.keep_out,
  notify: notifyOf(row.notify),
  noticeSeenAt: row.notice_seen_at === null ? null : new Date(row.notice_seen_at),
  joinedAt: new Date(row.joined_at),
});

/**
 * Stores a look as the room's next revision. Who chose it is not recorded: the kit is the maker's own pick from a closed vocabulary,
 * checked before it gets here, so `model` and `role_version` only say that a person, not a model, wrote it.
 */
export async function insertKit(trx: Transaction<Database>, roomId: string, kit: object, now: Date): Promise<void> {
  await sql`
    insert into rooms.room_identity (room_id, revision, kit, kit_version, role_version, model, proposed_at)
    select ${roomId}::uuid, coalesce(max(revision), 0) + 1, ${JSON.stringify(kit)}::jsonb, ${ROOM_KIT_VERSION}, 'maker.v1', 'person', ${now}
    from rooms.room_identity where room_id = ${roomId}::uuid`.execute(trx);
}

/** The locked room's row with its cast. */
async function readRoomRow(lock: RoomLock): Promise<RoomRow> {
  const room = await sharedTransactionOf(lock.shared)
    .selectFrom('rooms.rooms as room')
    .select(ROOM_COLUMNS)
    .select(CAST_JSON.as('residents'))
    .select(FACE_JSON.as('face'))
    .where('room.room_id', '=', lock.roomId)
    .executeTakeFirstOrThrow();
  return roomOf(room);
}

/** Postgres room rows (migration 0062). The use cases decide who may read or write; this only runs queries. */
export const roomStore: RoomStore = {
  async lock(scope, roomId, mode) {
    const shared = await enterSharedRoot(scope, {
      kind: ROOM_ROOT_KIND,
      id: roomId,
      lock: async (trx) => {
        // A deleted room is not there, and neither is an engine room still being formed (it has no members and nobody may see it
        // before it opens): every command and read of either ends as for a room that never existed.
        const row = trx
          .selectFrom('rooms.rooms')
          .select('room_id')
          .where('room_id', '=', roomId)
          .where('status', 'not in', ['deleted', 'forming']);
        const locked = await (mode === 'read' ? row.forShare() : row.forUpdate()).executeTakeFirst();
        return locked !== undefined;
      },
    });
    return shared === undefined ? undefined : { shared, roomId };
  },

  roomRow: readRoomRow,

  async standing(lock, accountId): Promise<Standing> {
    const trx = sharedTransactionOf(lock.shared);
    const room = await readRoomRow(lock);
    const own = await trx
      .selectFrom('rooms.members')
      .select(MEMBER_COLUMNS)
      .where('room_id', '=', lock.roomId)
      .where('account_id', '=', accountId)
      .executeTakeFirst();
    // An invitation counts while the member who made it is still a member.
    const invitation = await sql<{ invited: boolean }>`
      select exists (
        select 1 from rooms.invitations invitation
        join rooms.members inviter on inviter.room_id = invitation.room_id
          and inviter.account_id = invitation.inviter_account_id and inviter.ended_at is null
        where invitation.room_id = ${lock.roomId}::uuid and invitation.invitee_account_id = ${accountId}::uuid
      ) as invited`.execute(trx);
    const moderator = await trx
      .selectFrom('rooms.members')
      .select('account_id')
      .where('room_id', '=', lock.roomId)
      .where('role', '=', 'moderator')
      .where('ended_at', 'is', null)
      .limit(1)
      .executeTakeFirst();
    return {
      room,
      own: own === undefined ? undefined : memberOf(own),
      invited: invitation.rows[0]?.invited === true,
      hasModerator: moderator !== undefined,
    };
  },

  async membersAmong(lock, accountIds) {
    if (accountIds.length === 0) return new Set();
    const rows = await sharedTransactionOf(lock.shared)
      .selectFrom('rooms.members')
      .select('account_id')
      .where('room_id', '=', lock.roomId)
      .where('account_id', 'in', [...accountIds])
      .where('ended_at', 'is', null)
      .execute();
    return new Set(rows.map((row) => row.account_id));
  },

  async memberOf(lock, accountId) {
    const row = await sharedTransactionOf(lock.shared)
      .selectFrom('rooms.members')
      .select(MEMBER_COLUMNS)
      .where('room_id', '=', lock.roomId)
      .where('account_id', '=', accountId)
      .executeTakeFirst();
    return row === undefined ? undefined : memberOf(row);
  },

  async listFor(scope, accountId) {
    const rows = await sql<RoomColumns & { standing: 'member' | 'moderator' | 'invited'; notify: string | null }>`
      select ${ROOM_FIELDS}, ${CAST_JSON} as residents, ${FACE_JSON} as face,
        case when member.role = 'moderator' then 'moderator' else 'member' end as standing, member.notify as notify,
        member.joined_at as at
      from rooms.members member
      join rooms.rooms room on room.room_id = member.room_id
      where member.account_id = ${accountId}::uuid and member.ended_at is null and room.status <> 'deleted'
      union all
      select ${ROOM_FIELDS}, ${CAST_JSON} as residents, ${FACE_JSON} as face, 'invited' as standing,
        null::text as notify, invitation.created_at as at
      from rooms.invitations invitation
      join rooms.rooms room on room.room_id = invitation.room_id
      where invitation.invitee_account_id = ${accountId}::uuid and room.status <> 'deleted'
        and exists (
          select 1 from rooms.members inviter
          where inviter.room_id = invitation.room_id and inviter.account_id = invitation.inviter_account_id
            and inviter.ended_at is null)
        and not exists (
          select 1 from rooms.members self
          where self.room_id = invitation.room_id and self.account_id = invitation.invitee_account_id
            and (self.ended_at is null or self.ended_by = 'removed'))
      order by at desc, room_id
      limit 100`.execute(transactionOf(scope));
    return rows.rows.map((row) => ({
      room: roomOf(row),
      standing: row.standing,
      notify: row.notify === null ? undefined : notifyOf(row.notify),
    }));
  },

  async unreadFor(scope, accountId, roomIds, blockedAuthors) {
    if (roomIds.length === 0) return new Map();
    const rows = await sql<{ room_id: string; unread: number }>`
      with mine as (
        select member.room_id, member.account_id, member.joined_at, member.ai_level = 'off' as ai_off,
          feed.looked_at
        from rooms.members member
        left join lateral (
          select max(look.read_at) as looked_at
          from rooms.discussion_reads look
          join rooms.discussions post on post.discussion_id = look.discussion_id
          where look.account_id = member.account_id and post.room_id = member.room_id and post.kind = 'find'
        ) feed on true
        where member.account_id = ${accountId}::uuid and member.ended_at is null and member.notify = 'all'
          and member.room_id = any(${[...roomIds]}::uuid[]))
      select mine.room_id, (
        select count(*)::int from (
          select 1
          from rooms.discussions discussion
          join rooms.messages message on message.discussion_id = discussion.discussion_id
          left join rooms.discussion_reads mark
            on mark.discussion_id = discussion.discussion_id and mark.account_id = mine.account_id
          where discussion.room_id = mine.room_id
            and message.hidden_at is null and (message.body_text is not null or message.asset_id is not null)
            and message.topic_discussion_id is null
            and message.author_account_id is distinct from mine.account_id
            and (message.author_account_id is null or message.author_account_id <> all(${[...blockedAuthors]}::uuid[]))
            and (not mine.ai_off or message.trigger is null)
            and case
              when discussion.kind = 'find' then message.recorded_at > greatest(mine.joined_at, mine.looked_at)
              when mark.read_through_sequence is null then message.recorded_at > mine.joined_at
              else message.sequence > mark.read_through_sequence end
          limit 99) counted) as unread
      from mine`.execute(transactionOf(scope));
    return new Map(rows.rows.filter((row) => row.unread > 0).map((row) => [row.room_id, row.unread]));
  },

  async fellowsIn(scope, accountId, roomIds) {
    if (roomIds.length === 0) return [];
    const rows = await sql<{ account_id: string }>`
      select distinct account_id from rooms.members
      where room_id = any(${[...roomIds]}::uuid[]) and account_id <> ${accountId}::uuid`.execute(transactionOf(scope));
    return rows.rows.map((row) => row.account_id);
  },

  async notifyAmong(lock, accountIds) {
    if (accountIds.length === 0) return new Map();
    const rows = await sharedTransactionOf(lock.shared)
      .selectFrom('rooms.members')
      .select(['account_id', 'notify'])
      .where('room_id', '=', lock.roomId)
      .where('account_id', 'in', [...accountIds])
      .where('ended_at', 'is', null)
      .execute();
    return new Map(rows.map((row) => [row.account_id, notifyOf(row.notify)]));
  },

  async forTopics(scope, accountId, topics) {
    if (topics.length === 0) return [];
    const wanted = new Set(topics.map((topic) => `${topic.kind}:${topic.id}`));
    const ids = [...new Set(topics.map((topic) => topic.id))];
    const rows = await sql<RoomColumns & { standing: 'member' | 'moderator' | 'invited' | 'none' }>`
      select ${ROOM_FIELDS}, ${CAST_JSON} as residents, ${FACE_JSON} as face,
        case
          when member.role = 'moderator' then 'moderator'
          when member.account_id is not null then 'member'
          when exists (
            select 1 from rooms.invitations invitation
            join rooms.members inviter on inviter.room_id = invitation.room_id
              and inviter.account_id = invitation.inviter_account_id and inviter.ended_at is null
            where invitation.room_id = room.room_id and invitation.invitee_account_id = ${accountId}::uuid
          ) then 'invited'
          else 'none'
        end as standing
      from rooms.rooms room
      left join rooms.members member on member.room_id = room.room_id
        and member.account_id = ${accountId}::uuid and member.ended_at is null
      where room.status not in ('closed', 'deleted') and room.topic_id = any(${ids}::text[])
        -- A room of another kind shows on the map of its members only: a station is a doorway, and nobody else is told it is there.
        and (room.kind = 'library' or member.account_id is not null)
      order by room.name, room.room_id
      limit 100`.execute(transactionOf(scope));
    return rows.rows
      .filter((row) => wanted.has(`${String(row.topic_kind)}:${String(row.topic_id)}`))
      .map((row) => ({ room: roomOf(row), standing: row.standing }));
  },

  async exists(scope, roomId) {
    const row = await transactionOf(scope)
      .selectFrom('rooms.rooms')
      .select('room_id')
      .where('room_id', '=', roomId)
      .executeTakeFirst();
    return row !== undefined;
  },

  async madeBy(scope, accountId) {
    const row = await transactionOf(scope)
      .selectFrom('rooms.rooms')
      .select((builder) => builder.fn.countAll<string>().as('made'))
      .where('maker_account_id', '=', accountId)
      .where('status', '<>', 'deleted')
      .executeTakeFirstOrThrow();
    return Number(row.made);
  },

  async createPrivate(scope, room) {
    const trx = transactionOf(scope);
    await trx
      .insertInto('rooms.rooms')
      .values({
        room_id: room.roomId,
        slug: room.slug,
        name: room.name,
        description: room.description,
        kind: 'private',
        maker_account_id: room.makerAccountId,
        created_at: room.now,
      })
      .execute();
    await ensureGeneral(trx, room.roomId, room.now);
    await insertKit(trx, room.roomId, room.kit, room.now);
  },

  async rename(lock, name) {
    await sharedTransactionOf(lock.shared)
      .updateTable('rooms.rooms')
      .set({ name })
      .where('room_id', '=', lock.roomId)
      .execute();
  },

  async setLook(lock, kit, now) {
    await insertKit(sharedTransactionOf(lock.shared), lock.roomId, kit, now);
  },

  async setInvitesOpen(lock, open) {
    await sharedTransactionOf(lock.shared)
      .updateTable('rooms.rooms')
      .set({ invites_open: open })
      .where('room_id', '=', lock.roomId)
      .execute();
  },

  async setMaker(lock, accountId) {
    await sharedTransactionOf(lock.shared)
      .updateTable('rooms.rooms')
      .set({ maker_account_id: accountId })
      .where('room_id', '=', lock.roomId)
      .execute();
  },

  async currentMembers(lock) {
    const rows = await sharedTransactionOf(lock.shared)
      .selectFrom('rooms.members')
      .select(['account_id', 'joined_at'])
      .where('room_id', '=', lock.roomId)
      .where('ended_at', 'is', null)
      .orderBy('joined_at')
      .orderBy('account_id')
      .execute();
    return rows.map((row) => ({ accountId: row.account_id, joinedAt: new Date(row.joined_at) }));
  },

  async markDeleted(lock, now) {
    await sharedTransactionOf(lock.shared)
      .updateTable('rooms.rooms')
      .set({ status: 'deleted', deleted_at: sql<Date>`coalesce(deleted_at, ${now})` })
      .where('room_id', '=', lock.roomId)
      .execute();
  },

  async join(lock, accountId, aiLevel, now) {
    const trx = sharedTransactionOf(lock.shared);
    const joined = await trx
      .insertInto('rooms.members')
      .values({ room_id: lock.roomId, account_id: accountId, role: 'member', joined_at: now, ai_level: aiLevel })
      // A person who comes back is an ordinary member (a moderator's role is the operator's to give again) and keeps
      // the AI level, keep-out choice, notification setting and notice mark they already made.
      .onConflict((conflict) =>
        conflict
          .columns(['room_id', 'account_id'])
          .doUpdateSet({ ended_at: null, ended_by: null, joined_at: now, role: 'member' }),
      )
      .returning('role')
      .executeTakeFirstOrThrow();
    await trx
      .deleteFrom('rooms.invitations')
      .where('room_id', '=', lock.roomId)
      .where('invitee_account_id', '=', accountId)
      .execute();
    return roleOf(joined.role);
  },

  async end(lock, accountId, by, now) {
    await sharedTransactionOf(lock.shared)
      .updateTable('rooms.members')
      .set({ ended_at: now, ended_by: by, role: 'member' })
      .where('room_id', '=', lock.roomId)
      .where('account_id', '=', accountId)
      .where('ended_at', 'is', null)
      .execute();
  },

  async madeFor(lock) {
    const row = await sharedTransactionOf(lock.shared)
      .selectFrom('rooms.rooms')
      .select('made_for')
      .where('room_id', '=', lock.roomId)
      .executeTakeFirst();
    return row?.made_for ?? undefined;
  },

  async memberTotal(lock) {
    const row = await sharedTransactionOf(lock.shared)
      .selectFrom('rooms.members')
      .select((builder) => builder.fn.countAll<string>().as('total'))
      .where('room_id', '=', lock.roomId)
      .where('ended_at', 'is', null)
      .executeTakeFirstOrThrow();
    return Number(row.total);
  },

  async setPreferences(lock, accountId, patch, now) {
    const trx = sharedTransactionOf(lock.shared);
    const changes = {
      ...(patch.aiLevel === undefined ? {} : { ai_level: patch.aiLevel }),
      ...(patch.keepOut === undefined ? {} : { keep_out: patch.keepOut }),
      ...(patch.notify === undefined ? {} : { notify: patch.notify }),
      // The first acknowledgement is the one that counts.
      ...(patch.noticeSeen === true ? { notice_seen_at: sql<Date>`coalesce(notice_seen_at, ${now})` } : {}),
    };
    const row = await trx
      .updateTable('rooms.members')
      .set(changes)
      .where('room_id', '=', lock.roomId)
      .where('account_id', '=', accountId)
      .returning(MEMBER_COLUMNS)
      .executeTakeFirstOrThrow();
    return memberOf(row);
  },

  async keepOutAmong(lock, accountIds) {
    if (accountIds.length === 0) return new Set();
    const rows = await sharedTransactionOf(lock.shared)
      .selectFrom('rooms.members')
      .select('account_id')
      .where('room_id', '=', lock.roomId)
      .where('account_id', 'in', [...accountIds])
      .where('keep_out', '=', true)
      .execute();
    return new Set(rows.map((row) => row.account_id));
  },

  async announce(lock, now) {
    await notifyRoomChanged(sharedTransactionOf(lock.shared), {
      roomId: lock.roomId,
      revision: now.getTime(),
      eventId: uuidv7(),
    });
  },

  async invite(lock, input) {
    await sharedTransactionOf(lock.shared)
      .insertInto('rooms.invitations')
      .values({
        room_id: lock.roomId,
        invitee_account_id: input.inviteeAccountId,
        inviter_account_id: input.inviterAccountId,
        created_at: input.now,
      })
      .onConflict((conflict) =>
        conflict.columns(['room_id', 'invitee_account_id']).doUpdateSet({
          inviter_account_id: input.inviterAccountId,
          created_at: input.now,
        }),
      )
      .execute();
  },

  async setStatus(lock, status) {
    await sharedTransactionOf(lock.shared)
      .updateTable('rooms.rooms')
      .set({ status })
      .where('room_id', '=', lock.roomId)
      .execute();
  },

  async wake(lock) {
    await sharedTransactionOf(lock.shared)
      .updateTable('rooms.rooms')
      .set({ status: 'open', rested_at: null })
      .where('room_id', '=', lock.roomId)
      .where('status', '=', 'resting')
      .execute();
  },

  async findReceipt(lock, key) {
    const found = await findSharedReceipt(lock.shared, key);
    return found.kind === 'new' || found.kind === 'replay'
      ? found
      : { kind: 'refused', code: found.kind === 'key_reused' ? 'command_key_reused' : 'unavailable' };
  },
  async beginReceipt(lock, key) {
    await insertSharedReceipt(lock.shared, key);
  },
  async completeReceipt(lock, key, outcome) {
    await completeSharedReceipt(lock.shared, key, outcome as { readonly [key: string]: CanonicalJson });
  },
};
