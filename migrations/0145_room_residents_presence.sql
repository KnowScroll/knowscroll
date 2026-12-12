-- #964 Rooms v6 PR 6: residents wake only while someone is here, hold short scenes and spend a growing allowance (#958, v6 5.4, 5.5).
--
-- rooms.ai_turns (owner: rooms, authoritative) is the ledger of every AI turn. This migration teaches it three things:
--   * Two new triggers. `scene`: one line of a short scene the residents hold while a person is here. `room_opened`: the explainer's
--     welcome of an engine room, with one opening question. Neither answers a message, so neither names one (`cause_message_id` stays
--     null); both name the scene they belong to.
--   * `scene_id`, `scene_line`, `scene_plan`. A scene is one model call that plans up to four lines, then one job for each line, a
--     short wait apart. The row of the first line is the scene's: it pays for the call, and `scene_plan` keeps the lines that were
--     planned and passed the checks, as words and passage handles (public library words, no person), until the last line is said or
--     the scene ends. Every later line is a row of its own, written when it is posted, so the ledger counts exactly the lines that
--     were said. (scene_id, scene_line) is unique, so a redelivered job cannot say a line twice.
--   * `dropped`: why a turn that was already paid for was not posted or a scene stopped: `nobody_here_at_post` (the room's last
--     lease lapsed between the decision and the post, so nothing is written), `human_spoke` (a person wrote, which ends a scene) and
--     `typing_hold` (a person kept typing past the bounded hold). The turn still counts: the call was made.
--   * A new cap word, `allowance`: the room has spent what it earned that UTC day (see rooms.room_presence_time). The fixed 40 a day
--     of D-164 goes; `room_day` stays only for the one conversation starter a room may have in 24 hours.
-- rooms.messages.trigger takes the same two words.
--
-- rooms.room_presence_time (owner: rooms, authoritative) is one row for each room: how long people have had it open today, added over
-- every person (two people for an hour is two hours), by UTC day. It is the "present-person-hours" half of the allowance and it names
-- no account: a person's own lease row says when they were here, and this row only adds the time up. It is rewritten by the member's
-- presence command, in the same statement that renews their lease.
--
-- rooms.residents_rest (owner: rooms, authoritative) is one row for each UTC day on which the room reasoning scope ran out of budget
-- (the world's own daily caps and the ambient share). While today's row exists no resident speaks unprompted anywhere and the room says
-- "Residents are resting today". It names no room and no person.
--
-- Query shapes: the scenes of a room, newest first (index on room and time, partial on the first line); the lines of a scene (unique
--   index on scene and line); the room's presence time (primary key); today's rest (primary key).
-- Locking: ACCESS EXCLUSIVE on rooms.ai_turns and rooms.messages for each ALTER, held to the end of the transaction. Both tables hold
--   only what people and residents have written so far on dev (a few thousand rows) and every statement is bounded by the 60 s
--   statement timeout; a lock that cannot be had in 5 s fails the migration instead of queueing behind a request. The new checks are
--   added NOT VALID and validated, as earlier migrations do.
-- Growth: rooms.room_presence_time is one row for each room (a day's total replaces the day before). rooms.residents_rest is one row a
--   day, and the command that writes it deletes the rows older than a week. A scene adds at most four ai_turns rows.
-- Retention and erasure: nothing here names an account, so a Clear or an account deletion leaves all of it with the room (a room is
--   communication, D-042). rooms.room_presence_time is removed with its room (cascade).
-- Rollout: additive for the previous binary except for the checks: it neither reads nor writes the new columns and tables, never writes
--   the new triggers, and reads `room_day` refusals as before. The previous binary's 40-a-day cap is simply not enforced while the
--   new one runs, which is the point.
set local lock_timeout = '5s';
set local statement_timeout = '60s';

alter table rooms.ai_turns
  add column scene_id uuid,
  add column scene_line smallint,
  add column scene_plan jsonb,
  add column dropped text;

-- squawk-ignore ban-drop-constraint
alter table rooms.ai_turns drop constraint ai_turns_trigger_check;
alter table rooms.ai_turns
  add constraint ai_turns_trigger_check check (
    trigger in ('asked', 'unanswered_question', 'overstated_claim', 'answer_overstated', 'feed_find', 'memory_refresh',
      'conversation_starter', 'scene', 'room_opened')
  ) not valid;
-- squawk-ignore constraint-missing-not-valid
alter table rooms.ai_turns validate constraint ai_turns_trigger_check;

-- squawk-ignore ban-drop-constraint
alter table rooms.ai_turns drop constraint ai_turns_decided_by_check;
alter table rooms.ai_turns
  add constraint ai_turns_decided_by_check check (
    decided_by in ('asked_bounds', 'caps_clear', 'ratio', 'room_hour', 'room_day', 'allowance', 'resident_hour', 'person_hour',
      'feed_day')
  ) not valid;
-- squawk-ignore constraint-missing-not-valid
alter table rooms.ai_turns validate constraint ai_turns_decided_by_check;

alter table rooms.ai_turns
  add constraint ai_turns_dropped_check check (dropped is null or dropped in ('nobody_here_at_post', 'human_spoke', 'typing_hold')) not valid;
-- squawk-ignore constraint-missing-not-valid
alter table rooms.ai_turns validate constraint ai_turns_dropped_check;

-- The decision check of 0138, with a scene line and a greeting added: neither names a message, both name a discussion, both are decided by
-- caps (or refused by one), and a scene's plan sits on its first line only.
-- squawk-ignore ban-drop-constraint
alter table rooms.ai_turns drop constraint ai_turns_decision_check;
alter table rooms.ai_turns
  add constraint ai_turns_decision_check check (
    ((trigger = 'asked') = (command_id is not null))
    and ((trigger = 'asked') = (ask_kind is not null))
    and (trigger <> 'asked' or ((ask_kind = 'ask') = (cause_message_id is null)))
    -- A reply to a message names it; an ask, a find, a refresh, a scene line and a greeting do not need one.
    and (trigger in ('asked', 'feed_find', 'memory_refresh', 'scene', 'room_opened') or cause_message_id is not null)
    and (trigger not in ('feed_find', 'memory_refresh', 'scene', 'room_opened') or cause_message_id is null)
    and ((trigger = 'feed_find') = (find_asset_id is not null))
    -- A find has a discussion exactly when it was posted; a refresh never has one; every other turn always has one.
    and (trigger <> 'feed_find' or ((state = 'completed') = (discussion_id is not null)))
    and (trigger <> 'memory_refresh' or discussion_id is null)
    and (trigger in ('feed_find', 'memory_refresh') or discussion_id is not null)
    and (trigger <> 'asked' or decided_by = 'asked_bounds')
    and (trigger = 'asked' or decided_by <> 'asked_bounds')
    and (trigger not in ('feed_find', 'memory_refresh')
      or decided_by in ('caps_clear', 'room_hour', 'room_day', 'allowance', 'feed_day'))
    and ((state = 'refused') = (decided_by in ('ratio', 'room_hour', 'room_day', 'allowance', 'resident_hour', 'person_hour', 'feed_day')))
    and (state <> 'refused' or not dispatched)
    and ((held_kind is null) = (held_text is null))
    and (held_text is null or (dispatched and attempt_id is not null))
    -- A scene or a greeting belongs to a scene, at a line; its plan is kept on the first line, and only for a turn that cost a call.
    and ((trigger in ('scene', 'room_opened')) = (scene_id is not null))
    and ((scene_id is null) = (scene_line is null))
    and (scene_line is null or scene_line between 1 and 4)
    and (scene_plan is null or (scene_line = 1 and dispatched))
    and (dropped is null or trigger in ('scene', 'room_opened') or state = 'failed')
  ) not valid;
-- squawk-ignore constraint-missing-not-valid
alter table rooms.ai_turns validate constraint ai_turns_decision_check;

-- A line of a scene is said once, and a room's scenes are found newest first by the quiet and quarter-hour rules.
-- The tables hold a few thousand rows at rollout and the migrator runs in one transaction, so these cannot be built concurrently.
-- squawk-ignore require-concurrent-index-creation
create unique index ai_turns_scene_line on rooms.ai_turns(scene_id, scene_line) where scene_id is not null;
-- squawk-ignore require-concurrent-index-creation
create index ai_turns_scenes on rooms.ai_turns(room_id, created_at desc) where scene_line = 1;

-- The messages say why a resident spoke: a scene line or a greeting are two new reasons.
-- squawk-ignore ban-drop-constraint
alter table rooms.messages drop constraint messages_trigger_check;
alter table rooms.messages
  add constraint messages_trigger_check check (
    trigger in ('unanswered_question', 'overstated_claim', 'answer_overstated', 'feed_find', 'conversation_starter',
      'scene', 'room_opened')
  ) not valid;
-- squawk-ignore constraint-missing-not-valid
alter table rooms.messages validate constraint messages_trigger_check;

-- The operator's view of AI turns shows why a paid turn was not posted.
create or replace view ops.room_turns as
select
  turn.turn_id,
  turn.room_id,
  turn.discussion_id,
  turn.trigger,
  turn.resident_id,
  turn.state,
  turn.decided_by,
  turn.dispatched,
  turn.created_at,
  turn.ask_kind,
  turn.dropped
from rooms.ai_turns as turn;
comment on view ops.room_turns is
  'AI turns of rooms, asked or unprompted: ids, trigger, the kind of ask, state, the cap that decided it, why a paid turn was dropped and when. No message text, no person, no prompt.';

-- How long people have had each room open today, added over every person.
create table rooms.room_presence_time (
  room_id uuid primary key references rooms.rooms(room_id) on delete cascade,
  day date not null,
  present_ms bigint not null check (present_ms >= 0)
);
comment on table rooms.room_presence_time is
  'Rooms: how long people have had the room open on one UTC day, added over every person: the present-person-hours of the residents'' allowance. Names no account.';

-- The UTC days on which the room reasoning scope ran out of budget.
create table rooms.residents_rest (
  day date primary key,
  noted_at timestamptz not null
);
comment on table rooms.residents_rest is
  'Rooms: a UTC day on which the room reasoning scope ran out of budget; residents speak unprompted nowhere while today''s row exists. Names no room and no person.';
