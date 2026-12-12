-- #967 Rooms v6 PR 9: the public library rooms go (#958, D-486). Only engine rooms and private rooms remain.
--
-- The code that seeded, joined, moderated and showed the six public rooms went first, in the commit before this one. This migration
-- removes what is left of them in the database: the rooms of kind `library` and every row that belongs to them, the stored join rule,
-- and the values the CHECK constraints still allowed only for them (the kind `library`, the member role `moderator`, the room status
-- `paused`, and a cast written by `library`).
--
-- Owner: rooms. It also deletes rows of `notices.notices` and `receipts.shared_commands` that point at the deleted rooms: both are
-- written by rooms' use cases, and a row that names a room that is gone can never be shown or replayed. `feedback.reports` keeps its
-- `room_id`: a report is the safety team's record and holds no foreign key to a room, as when a private room is purged. `matchmaker.invites`
-- only ever named engine rooms.
-- Rows deleted first, in the order the purge job of a deleted room uses (`rooms/adapters/postgres-purge.ts`), so no foreign key blocks a
-- later step. The set of rooms is named once, in a temporary table that lapses at the end of the transaction:
--   1. A Reel request whose attempt is still open (`queued` or `making` with an attempt) loses its room, discussion and message and stays:
--      cutroom-v2 has the job, it is paid for and counts against the day's limits, and the Reel feed settles it when the attempt closes.
--      Every other request of these rooms is deleted.
--   2. A topic that began from a message loses the link to it (`origin_message_id`), so the messages can go.
--   3. What names a message or a discussion: reactions, mentions, Useful marks, snippets, votes on posts and debates, discussion read
--      marks, debates, typing holds. Then the room's memory and its AI turns (the memory names a turn; a turn names a message).
--   4. The messages (all of a room's in one statement, so a reply and the message it answers go together), then the discussions.
--   5. The room's sky (votes, constellations, stars), summaries, read marks, presence, cast, look, Watch together (viewers, then
--      sessions), members, invitations and invite links, and the room's commands kept as receipts.
--   6. The notices that name the room, and at last the rooms.
-- What a deleted row held: the messages and members of the library rooms (people's words and who joined), the residents' turns and
-- notes, and a room's sky. A person's own universe, taste, history and friends are not touched: a room is communication, and none of
-- it was consumption evidence.
-- Then the columns and checks:
--   rooms.rooms.join_rule is dropped (nothing has read it since 0143, and 0144 let it be null). The kind CHECK is narrowed to
--   `engine` and `private`; the status CHECK loses `paused` (only a library room's moderator paused a room, and the pause command is
--   gone); `rooms.members.role` keeps its column but may only be `member` (the moderator role was only named for library rooms by the
--   operator); `rooms.room_cast.written_by` loses `library`. Any row that still has a removed value is first brought to the
--   ordinary one: a `moderator` becomes a `member`, a `paused` room becomes `open`. None is expected outside the library rooms, and
--   the dry run on the database says how many there are. Each narrowed CHECK is added `NOT VALID` and then validated, as earlier
--   migrations do.
-- Query shapes: none new. Every table is already read by room, discussion or account; the narrowed checks only remove values.
-- Locking: ACCESS EXCLUSIVE on each table it alters, held to the end of the transaction. The tables hold a handful of rows on dev and
--   are small on live, every statement is bounded by the 60 s statement timeout, and a lock that cannot be had in 5 s fails the
--   migration instead of queueing behind a request.
-- Growth: none. Retention: what is deleted here is deleted for good (a verified backup comes first on live, as for every migration).
-- Erasure: nothing new. The rows deleted held account IDs (members, message authors, invitations, read marks) and the rooms erasure
--   declaration already covers each table; `join_rule` held no account.
-- Rollout: not backward compatible, by design: the previous binary still seeds, joins and moderates a `library` room and writes the
--   dropped column and the removed values. Run the migration with the new binary and start it together with the API, as for 0139.
set local lock_timeout = '5s';
set local statement_timeout = '60s';

-- The rooms that go, named once so each step below reads the same set.
create temporary table v6_public_rooms on commit drop as
select room_id from rooms.rooms where kind = 'library';
create temporary table v6_public_discussions on commit drop as
select discussion_id from rooms.discussions where room_id in (select room_id from v6_public_rooms);

-- 1. Reel requests: an open attempt keeps its row, without the room; every other request of these rooms is deleted.
update rooms.reel_requests
set room_id = null, discussion_id = null, message_id = null
where room_id in (select room_id from v6_public_rooms) and state in ('queued', 'making') and attempt_id is not null;
delete from rooms.reel_requests where room_id in (select room_id from v6_public_rooms);

-- 2. A topic that began from a message loses the link.
update rooms.discussions set origin_message_id = null, title_derived = false
where discussion_id in (select discussion_id from v6_public_discussions) and origin_message_id is not null;

-- 3. What names a message or a discussion.
delete from rooms.message_reactions where discussion_id in (select discussion_id from v6_public_discussions);
delete from rooms.message_mentions where discussion_id in (select discussion_id from v6_public_discussions);
delete from rooms.message_useful
where message_id in (select message_id from rooms.messages where discussion_id in (select discussion_id from v6_public_discussions));
delete from rooms.message_snippets
where message_id in (select message_id from rooms.messages where discussion_id in (select discussion_id from v6_public_discussions));
delete from rooms.post_votes where discussion_id in (select discussion_id from v6_public_discussions);
delete from rooms.discussion_reads where discussion_id in (select discussion_id from v6_public_discussions);
delete from rooms.debate_votes where discussion_id in (select discussion_id from v6_public_discussions);
delete from rooms.debates where discussion_id in (select discussion_id from v6_public_discussions);
delete from rooms.typing_holds where discussion_id in (select discussion_id from v6_public_discussions);
delete from rooms.room_memory where room_id in (select room_id from v6_public_rooms);
delete from rooms.ai_turns where room_id in (select room_id from v6_public_rooms);

-- 4. The messages, then the discussions.
delete from rooms.messages where discussion_id in (select discussion_id from v6_public_discussions);
delete from rooms.discussions where room_id in (select room_id from v6_public_rooms);

-- 5. The rest of what belongs to a room.
delete from rooms.constellation_votes where room_id in (select room_id from v6_public_rooms);
delete from rooms.constellations where room_id in (select room_id from v6_public_rooms);
delete from rooms.stars where room_id in (select room_id from v6_public_rooms);
delete from rooms.summaries where room_id in (select room_id from v6_public_rooms);
delete from rooms.read_positions where room_id in (select room_id from v6_public_rooms);
delete from rooms.room_presence where room_id in (select room_id from v6_public_rooms);
delete from rooms.room_presence_time where room_id in (select room_id from v6_public_rooms);
delete from rooms.room_cast where room_id in (select room_id from v6_public_rooms);
delete from rooms.room_identity where room_id in (select room_id from v6_public_rooms);
delete from rooms.watch_viewers
where session_id in (select session_id from rooms.watch_sessions where room_id in (select room_id from v6_public_rooms));
delete from rooms.watch_sessions where room_id in (select room_id from v6_public_rooms);
delete from rooms.members where room_id in (select room_id from v6_public_rooms);
delete from rooms.invitations where room_id in (select room_id from v6_public_rooms);
delete from rooms.invite_links where room_id in (select room_id from v6_public_rooms);
delete from receipts.shared_commands
where scope_kind = 'rooms_room' and scope_id in (select room_id from v6_public_rooms);

-- 6. The notices that name the room, and the rooms.
delete from notices.notices where room_id in (select room_id from v6_public_rooms);
delete from rooms.rooms where room_id in (select room_id from v6_public_rooms);

-- Values that only a library room could have, brought to the ordinary one before the checks that refuse them.
update rooms.members set role = 'member' where role = 'moderator';
update rooms.rooms set status = 'open' where status = 'paused';

-- The stored join rule: the kind says how a room is joined.
-- squawk-ignore ban-drop-column
alter table rooms.rooms drop column join_rule;

-- squawk-ignore ban-drop-constraint
alter table rooms.rooms drop constraint rooms_kind_check;
alter table rooms.rooms add constraint rooms_kind_check check (kind in ('engine', 'private')) not valid;
-- squawk-ignore constraint-missing-not-valid
alter table rooms.rooms validate constraint rooms_kind_check;

-- squawk-ignore ban-drop-constraint
alter table rooms.rooms drop constraint rooms_status_check;
alter table rooms.rooms
  add constraint rooms_status_check check (status in ('open', 'closed', 'deleted', 'forming', 'resting')) not valid;
-- squawk-ignore constraint-missing-not-valid
alter table rooms.rooms validate constraint rooms_status_check;

-- squawk-ignore ban-drop-constraint
alter table rooms.members drop constraint members_role_check;
alter table rooms.members add constraint members_role_check check (role = 'member') not valid;
-- squawk-ignore constraint-missing-not-valid
alter table rooms.members validate constraint members_role_check;

-- squawk-ignore ban-drop-constraint
alter table rooms.room_cast drop constraint room_cast_written_by_check;
alter table rooms.room_cast
  add constraint room_cast_written_by_check check (written_by in ('operator', 'room_writer')) not valid;
-- squawk-ignore constraint-missing-not-valid
alter table rooms.room_cast validate constraint room_cast_written_by_check;
