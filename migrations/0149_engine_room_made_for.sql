-- #965 Rooms v6 PR 7, task 3: an engine room says how many readers it was made for ("Room opened · made for 5 readers", V6_P03).
--
-- rooms.rooms (owner: rooms) gains `made_for`: how many readers were asked in when the matchmaker wrote the room. It is the room's own
--   number, set once when the room is stored and never changed: a person who joins later, or leaves, does not move it. It is the
--   figure the invitation card shows ("Matched · 5 readers"), kept on the room so a member reads it every time they open the room.
--   It names no one and says nothing of why anyone was matched. Null for a room that was not written by the matchmaker (library and
--   private rooms, and any engine room made before this migration).
-- Query shapes: read by `room_id` (the primary key) when a member opens an engine room; every existing shape is unchanged.
-- Growth: no new rows. One nullable column on rooms (a handful of rows on dev).
-- Retention and erasure: names no account. Clear and account deletion are as before: a room and its figure stay for the people in it.
-- Locking: ACCESS EXCLUSIVE on rooms.rooms for the ALTER, held to the end of the transaction. The table is a handful of rows on dev;
--   a lock that cannot be had in 5 s fails the migration instead of queueing behind a request.
-- Rollout: additive. The previous binary ignores the column, so it may run before or with the new binary.
set local lock_timeout = '5s';
set local statement_timeout = '60s';

alter table rooms.rooms add column made_for smallint check (made_for between 1 and 20);
