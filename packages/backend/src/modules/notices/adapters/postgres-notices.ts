import { sql } from 'kysely';
import { transactionOf } from '../../../infrastructure/postgres/personal-scope.js';
import type { NoticeKind, NoticeStore, StoredNotice, UnreadMention } from '../application/ports.js';

interface NoticeColumns {
  notice_id: string;
  kind: string;
  room_id: string;
  discussion_id: string | null;
  message_sequence: string | null;
  actor_account_id: string | null;
  actor_resident: string | null;
  created_at: Date | string;
  read_at: Date | string | null;
}

const noticeKindOf = (kind: string): NoticeKind => {
  if (kind === 'mention' || kind === 'match_invite' || kind === 'member_joined') return kind;
  throw new Error('NOTICE_KIND_UNKNOWN');
};

const storedOf = (row: NoticeColumns): StoredNotice => ({
  noticeId: row.notice_id,
  kind: noticeKindOf(row.kind),
  roomId: row.room_id,
  discussionId: row.discussion_id,
  messageSequence: row.message_sequence === null ? null : Number(row.message_sequence),
  actorAccountId: row.actor_account_id,
  actorResident: row.actor_resident,
  createdAt: new Date(row.created_at),
  readAt: row.read_at === null ? null : new Date(row.read_at),
});

/** Postgres notice rows (migration 0141). Reads only this module's table: whether a notice may still be shown is Rooms' to say. */
export const noticeStore: NoticeStore = {
  async insert(scope, rows) {
    if (rows.length === 0) return;
    await transactionOf(scope)
      .insertInto('notices.notices')
      .values(
        rows.map((row) => ({
          notice_id: row.noticeId,
          account_id: row.accountId,
          kind: row.kind,
          room_id: row.roomId,
          discussion_id: row.discussionId ?? null,
          message_sequence: row.messageSequence ?? null,
          actor_account_id: row.actor?.kind === 'person' ? row.actor.accountId : null,
          actor_resident: row.actor?.kind === 'resident' ? row.actor.residentId : null,
          created_at: row.createdAt,
        })),
      )
      .execute();
  },

  async page(scope, accountId, query) {
    const after =
      query.after === undefined
        ? sql``
        : sql`and (created_at, notice_id) < (${query.after.createdAt}, ${query.after.noticeId}::uuid)`;
    const rows = await sql<NoticeColumns>`
      select notice_id, kind, room_id, discussion_id, message_sequence::text as message_sequence, actor_account_id,
        actor_resident, created_at, read_at
      from notices.notices
      where account_id = ${accountId}::uuid ${after}
      order by created_at desc, notice_id desc
      limit ${query.limit}`.execute(transactionOf(scope));
    return rows.rows.map(storedOf);
  },

  async markIds(scope, accountId, noticeIds, now) {
    const result = await sql`
      update notices.notices set read_at = ${now}
      where account_id = ${accountId}::uuid and notice_id = any(${[...noticeIds]}::uuid[]) and read_at is null`.execute(
      transactionOf(scope),
    );
    return Number(result.numAffectedRows ?? 0);
  },

  async markRoom(scope, accountId, roomId, now) {
    const result = await sql`
      update notices.notices set read_at = ${now}
      where account_id = ${accountId}::uuid and room_id = ${roomId}::uuid and kind = 'mention' and read_at is null`.execute(
      transactionOf(scope),
    );
    return Number(result.numAffectedRows ?? 0);
  },

  async unreadMentions(scope, accountId, roomIds, limitPerRoom): Promise<readonly UnreadMention[]> {
    if (roomIds.length === 0) return [];
    // One bounded look for each room, newest first, so a busy room cannot push an older room's mentions out of the answer.
    const rows = await sql<NoticeColumns>`
      select notice.notice_id, notice.kind, notice.room_id, notice.discussion_id, notice.message_sequence::text as message_sequence,
        notice.actor_account_id, notice.actor_resident, notice.created_at, notice.read_at
      from unnest(${[...roomIds]}::uuid[]) as room(room_id)
      cross join lateral (
        select * from notices.notices
        where account_id = ${accountId}::uuid and kind = 'mention' and read_at is null and room_id = room.room_id
        order by created_at desc, notice_id desc
        limit ${limitPerRoom}
      ) notice`.execute(transactionOf(scope));
    return rows.rows.map((row) => ({ ...storedOf(row), actorAccountId: row.actor_account_id }));
  },
};
