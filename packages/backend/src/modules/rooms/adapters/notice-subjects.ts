import { sql } from 'kysely';
import { transactionOf } from '../../../infrastructure/postgres/personal-scope.js';
import type { NoticeSubject, ReadNoticeSubjects } from '../../notices/public.js';

/**
 * What the notices of one account may still say about this room: the room's name and, for a mention, the words of the message as they
 * stand now. Notices keep only a pointer, so this is where a mention stops being shown: the message was hidden by a moderator or has
 * no words (a deleted account's), the person left the room or came back after the mention was made (what was said while they were
 * away was never theirs to catch up on), or they turned the room Off. A notice that points at no message is shown with its room's name.
 * One query over the caller's own notices; it reads no other person's setting.
 */
export const readNoticeSubjects: ReadNoticeSubjects = async (scope, accountId, refs) => {
  if (refs.length === 0) return new Map();
  const rows = await sql<{ notice_id: string; room_name: string; body_text: string | null }>`
    select ref.notice_id, room.name as room_name, message.body_text
    from unnest(
      ${refs.map((ref) => ref.noticeId)}::uuid[], ${refs.map((ref) => ref.roomId)}::uuid[],
      ${refs.map((ref) => ref.discussionId)}::uuid[], ${refs.map((ref) => ref.messageSequence)}::bigint[],
      ${refs.map((ref) => ref.createdAt)}::timestamptz[]
    ) as ref(notice_id, room_id, discussion_id, sequence, created_at)
    join rooms.rooms room on room.room_id = ref.room_id
    left join rooms.discussions discussion
      on discussion.discussion_id = ref.discussion_id and discussion.room_id = ref.room_id
    left join rooms.messages message
      on message.discussion_id = discussion.discussion_id and message.sequence = ref.sequence
    where ref.discussion_id is null or (
      message.hidden_at is null and message.body_text is not null
      and exists (
        select 1 from rooms.members member
        where member.room_id = ref.room_id and member.account_id = ${accountId}::uuid
          and member.ended_at is null and member.joined_at <= ref.created_at and member.notify <> 'off'))`.execute(
    transactionOf(scope),
  );
  return new Map(
    rows.rows.map((row): [string, NoticeSubject] => [
      row.notice_id,
      { roomName: row.room_name, text: row.body_text ?? undefined },
    ]),
  );
};
