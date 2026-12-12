-- #964 Rooms v6 PR 6 review fix: a scene holds back the lines it has planned but not yet said (D-496).
--
-- rooms.ai_turns.scene_reserved (owner: rooms, authoritative): on the first row of a scene only, the lines the scene still has to say
-- after the one that row stands for, counted against the room's allowance and its hourly ceiling until they are said or the scene stops.
-- It is set when the scene is decided (the most lines the allowance and the hour leave, less the first), set to what the plan kept once
-- the plan is made, lowered by one when each later line is posted (that line is then a row of its own), and set to zero when the scene
-- ends, fails, is declined or is taken to be lost. Without it, a find decided while a scene runs sees only the first line spent, and
-- can overspend the day's allowance and the hour by up to three turns. Every other row holds zero. A plain count, no account.
--
-- Query shapes: unchanged. The allowance and the hourly count already scan the room's turns of the day; they now also add this column
--   for the scene rows among them (index `ai_turns_scenes` on the room's first lines, newest first).
-- Locking: ACCESS EXCLUSIVE on rooms.ai_turns for the ALTER, held to the end of the transaction. The table holds a few thousand rows on
--   dev; a constant default is a metadata change, not a rewrite, and the 60 s statement timeout bounds the check's validation. A lock
--   that cannot be had in 5 s fails the migration instead of queueing behind a request.
-- Growth: none, a column of four bytes on rows that already exist.
-- Retention and erasure: names no account and no person; a Clear and an account deletion leave it with the room's ledger.
-- Rollout: additive for the previous binary: it neither reads nor writes the column, which defaults to zero. It also never reserves, so
--   while it runs the allowance is as it was before this column.
set local lock_timeout = '5s';
set local statement_timeout = '60s';

alter table rooms.ai_turns add column scene_reserved integer not null default 0;

-- Only a scene's first row holds a reservation, and at most the three lines after the first.
alter table rooms.ai_turns
  add constraint ai_turns_scene_reserved_check check (
    scene_reserved between 0 and 3 and (scene_reserved = 0 or scene_line = 1)
  ) not valid;
-- squawk-ignore constraint-missing-not-valid
alter table rooms.ai_turns validate constraint ai_turns_scene_reserved_check;
