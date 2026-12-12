-- #965 Rooms v6 PR 7, task 2: an engine room is written, invited, opened at two yeses, topped up, rested and deleted (#958, D-498).
--
-- rooms.rooms (owner: rooms) gains the statuses `forming` and `resting` and two times.
--   forming: the matchmaker wrote the room and invited its people, and fewer than two have said yes. Nobody can see it: it has no
--     members, `RoomStore.lock` does not find it, and nothing lists it. A room that is not opened before its invitations lapse is
--     deleted (status `deleted`) and its rows purged, so nothing is left of it.
--   resting: an open engine room with no message by a person for `RULES.engine.restAfterDays` (21) days. Members can read it; no
--     resident speaks in it, no one is invited to it and no one is added. A member's message wakes it (`RULES.engine.wakeOnMessage`).
--     A rested room is deleted after `KS_ROOMS_RESTING_DELETE_DAYS` (60) more days.
--   opened_at: when the room became `open` (two people said yes). Quiet days are counted from the later of this and the last message
--     by a person, so a room nobody has written in yet does not rest the moment it opens. Null for a room that was never formed
--     (library and private rooms, and any engine room made before this migration).
--   rested_at: when the room began resting; null while it is not resting. The 60 days are counted from it.
--   A CHECK says only an engine room is ever `forming` or `resting`.
-- matchmaker.invites (owner: matchmaker, authoritative) gains the room's topic and when the person became a member.
--   topic_kind, topic_id: the library topic the room is about, as the room's own topic (it is on the card; it is no one's reading).
--     It lets the matchmaker count a waiting invitation as a place on that topic, so the same people are not grouped on the same topic
--     again while their invitations wait. Both null or both set.
--   joined_at: when a person who said yes became a member of the room. A yes before the room opens leaves it null; the opening sets
--     it for everyone who had said yes. An invitation that is unanswered, or answered yes but not yet joined, holds one of the person's
--     places among their engine rooms; one that is answered no, or joined (the membership counts then), holds none.
-- Query shapes: the engine rooms by status for the settle (partial index `rooms_engine_lifecycle`, a handful of rows); the rooms whose
--   invitations have all lapsed with nobody joined (a grouped read of `matchmaker.invites`, which is small: a few rows for each person
--   for each night they are matched); every existing shape is unchanged.
-- Growth: no new rows. Two nullable columns on rooms (a handful of rows on dev) and three on invitations (empty until the matchmaker
--   writes a room).
-- Retention and erasure: names no account. Clear and account deletion are as before: the invitation rows go by `universe_id`, a room
--   and its times stay for the people in it.
-- Locking: ACCESS EXCLUSIVE on rooms.rooms and matchmaker.invites for the ALTERs, held to the end of the transaction. The tables are
--   a handful of rows on dev; the new CHECK is added NOT VALID and validated after, as earlier migrations do; a lock that cannot be had
--   in 5 s fails the migration instead of queueing behind a request.
-- Rollout: additive. The previous binary reads `status` through a closed list that fails loudly for a value it does not know, so run
--   the migration with the new binary, as for 0143: no room has either new status until the matchmaker writes one.
set local lock_timeout = '5s';
set local statement_timeout = '60s';

-- squawk-ignore ban-drop-constraint
alter table rooms.rooms drop constraint rooms_status_check;
alter table rooms.rooms
  add constraint rooms_status_check
  check (status in ('open', 'paused', 'closed', 'deleted', 'forming', 'resting')) not valid;
-- squawk-ignore constraint-missing-not-valid
alter table rooms.rooms validate constraint rooms_status_check;

alter table rooms.rooms add column opened_at timestamptz, add column rested_at timestamptz;

alter table rooms.rooms
  add constraint rooms_lifecycle_by_kind check (status not in ('forming', 'resting') or kind = 'engine') not valid;
-- squawk-ignore constraint-missing-not-valid
alter table rooms.rooms validate constraint rooms_lifecycle_by_kind;

-- The table is small, and the migrator runs in one transaction, so the index cannot be built concurrently.
-- squawk-ignore require-concurrent-index-creation
create index rooms_engine_lifecycle on rooms.rooms (status, room_id)
  where kind = 'engine' and status in ('forming', 'open', 'resting');

alter table matchmaker.invites
  add column topic_kind text check (topic_kind in ('planet', 'system')),
  add column topic_id text check (char_length(topic_id) between 1 and 160),
  add column joined_at timestamptz;
alter table matchmaker.invites
  add constraint matchmaker_invites_topic_together check ((topic_kind is null) = (topic_id is null)) not valid;
-- squawk-ignore constraint-missing-not-valid
alter table matchmaker.invites validate constraint matchmaker_invites_topic_together;
