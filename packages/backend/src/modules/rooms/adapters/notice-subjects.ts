import { sql } from 'kysely';
import { transactionOf } from '../../../infrastructure/postgres/personal-scope.js';
import type { NoticeSubject, ReadNoticeSubjects } from '../../notices/public.js';

/**
 * What the notices of one account may still say about this room: the room's name and, for a mention, the words of the message as they
 * stand now. Notices keep only a pointer, so this is where a notice stops being shown. Every kind needs the person to be a current
 * member who joined before the notice was made (what was said or done while they were away was never theirs to catch up on) and who
 * has not turned the room Off. A mention also needs its message to be shown: not hidden by the operator and still with words (a deleted
 * account's has none). A notice that points at no message is shown with its room's name.
 *
 * A notice about a resident (a scene's closing line asked the person in) also says the name that resident has in the room now; a resident
 * that has left the room's cast is not named, and the notice is still shown without it.
 *
 * A `match_invite` is for a person who is not yet a member, so it is exempt from the member check and from nothing else: a person who
 * is a member of that room and turned it Off is still not shown it. One query over the caller's own notices; it reads no other person's
 * setting.
 */
export const readNoticeSubjects: ReadNoticeSubjects = async (scope, accountId, refs) => {
  if (refs.length === 0) return new Map();
  const rows = await sql<{
    notice_id: string;
    room_name: string;
    body_text: string | null;
    resident_name: string | null;
  }>`
    select ref.notice_id, room.name as room_name, message.body_text, resident.name as resident_name
    from unnest(
      ${refs.map((ref) => ref.noticeId)}::uuid[], ${refs.map((ref) => ref.roomId)}::uuid[],
      ${refs.map((ref) => ref.discussionId)}::uuid[], ${refs.map((ref) => ref.messageSequence)}::bigint[],
      ${refs.map((ref) => ref.createdAt)}::timestamptz[], ${refs.map((ref) => ref.kind)}::text[],
      ${refs.map((ref) => ref.actorResident)}::text[]
    ) as ref(notice_id, room_id, discussion_id, sequence, created_at, kind, actor_resident)
    join rooms.rooms room on room.room_id = ref.room_id and room.status <> 'deleted'
    left join rooms.room_cast resident on resident.room_id = ref.room_id and resident.resident_id = ref.actor_resident
    left join rooms.discussions discussion
      on discussion.discussion_id = ref.discussion_id and discussion.room_id = ref.room_id
    left join rooms.messages message
      on message.discussion_id = discussion.discussion_id and message.sequence = ref.sequence
    where (ref.discussion_id is null or (message.hidden_at is null and message.body_text is not null))
      and case when ref.kind = 'match_invite'
        then not exists (
          select 1 from rooms.members member
          where member.room_id = ref.room_id and member.account_id = ${accountId}::uuid
            and member.ended_at is null and member.notify = 'off')
        else exists (
          select 1 from rooms.members member
          where member.room_id = ref.room_id and member.account_id = ${accountId}::uuid
            and member.ended_at is null and member.joined_at <= ref.created_at and member.notify <> 'off')
      end`.execute(transactionOf(scope));
  return new Map(
    rows.rows.map((row): [string, NoticeSubject] => [
      row.notice_id,
      {
        roomName: row.room_name,
        text: row.body_text ?? undefined,
        ...(row.resident_name === null ? {} : { residentName: row.resident_name }),
      },
    ]),
  );
};
