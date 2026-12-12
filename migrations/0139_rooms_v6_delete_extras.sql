-- #959 Rooms v6 deletes the room features the v5 and v6 screens do not draw (#958, D-488): Today and Spot the flaw, polls and quizzes,
-- Launch with Pixel and its replay, scouts, flair, kit approval and backdrop painting, a moderator's memory replace and the resident
-- introductions. The code went first, in earlier commits of the same pull request; this migration removes what is left of them in
-- the database: their rows, their tables and columns, and the values the CHECK constraints still allowed.
--
-- Owner: rooms. Everything it touches is rooms' own, plus the operator view `ops.room_faces`, which only counted rooms' tables.
-- Query shapes: none new. Every table here is already read by room, discussion or account; the narrowed checks only remove values.
-- Locking: ACCESS EXCLUSIVE on each table it alters, held to the end of the transaction. The tables are a handful of rows on dev and
-- small on live, every statement is bounded by the 60 s statement timeout, and a lock that cannot be had in 5 s fails the migration
-- instead of queueing behind a request. Run it with the new binary: an older process still writes the dropped tables and columns.
-- Rows deleted first, in this order, so no foreign key blocks a later step:
--   1. Derived words that read a message about to go are erased: a summary ("while you were away") and the room's memory are marked
--      stale, as account deletion does, and the next refresh writes them again from what is left.
--   2. The AI turns of the removed discussions, of removed messages and of scouts.
--   3. The messages of the discussions kind `today` and `intro`, and of every find a scout posted (a scout's note is the find's note:
--      without it the find has nothing to show), with their snippets and Useful marks; the votes and typing holds on those
--      discussions; then the discussions. A topic that began from one of those messages keeps its place but loses the link, and a
--      title made from that message becomes the neutral one, as it does when the message's author deletes their account.
--   4. The stars of Spot the flaw and of Launch. The stars that are left are numbered again in the order they were earned, seven to a
--      constellation, and a constellation (and its votes) that the left-over stars no longer fill is deleted, in the rooms that lost a
--      star. A room's sky is its stars, so the two always agree.
--   5. A moderator's memory text (the next scheduled refresh writes a derived one) and every kit that was not the approved one: from
--      here a room's current kit is its highest revision.
-- Then the view, the eleven tables, the columns and the indexes of the removed features go, and each CHECK that listed a removed value
-- is replaced by a narrower one (`NOT VALID`, then `VALIDATE`: the rows already comply, so the validation never rejects).
-- Retention: what is deleted here is deleted for good. Receipts and attempts in `reasoning.*` that name a removed role stay: they are
-- history of calls that were made. `reasoning` has no per-role configuration row for these roles, so nothing there changes.
-- Erasure: `rooms.activities`, `poll_votes`, `ritual_solves`, `launch_players`, `launch_answers`, `scouts`, `memory_edits` and the
-- columns `members.flair_choice`, `messages.agent_owner_account_id` and `room_memory.edited_by_account_id` held account IDs; the rooms
-- erasure declaration drops them in the same change, so an account deletion and an export read only what exists.
-- Rollout: not backward compatible, by design: the removed writers are gone from the binary this migration ships with. All earlier
-- SQL stays byte exact.
set local lock_timeout = '5s';
set local statement_timeout = '60s';

-- What goes, named once so each step below reads the same sets. The tables lapse at the end of the transaction.
create temporary table v6_removed_discussions on commit drop as
select discussion_id from rooms.discussions where kind in ('today', 'intro')
union
select discussion_id from rooms.messages where author_kind = 'agent';
create temporary table v6_removed_messages on commit drop as
select message_id from rooms.messages where discussion_id in (select discussion_id from v6_removed_discussions);
create temporary table v6_star_rooms on commit drop as
select distinct room_id from rooms.stars where act in ('daily_solved', 'launch_finished');

-- 1. Words that read a message that is about to go.
update rooms.summaries summary set state = 'stale', body = null, settled_at = coalesce(summary.settled_at, now())
where summary.state in ('queued', 'ready') and exists (
  select 1 from rooms.messages message
  join rooms.discussions discussion on discussion.discussion_id = message.discussion_id
  where message.message_id in (select message_id from v6_removed_messages)
    and discussion.room_id = summary.room_id
    and message.recorded_at > summary.covers_from and message.recorded_at <= summary.covers_through
);
update rooms.room_memory memory set state = 'stale', body = null, covers_from = null, covers_through = null,
  messages_read = 0, updated_at = now()
where memory.source = 'derived' and memory.state = 'ready' and exists (
  select 1 from rooms.messages message
  join rooms.discussions discussion on discussion.discussion_id = message.discussion_id
  where message.message_id in (select message_id from v6_removed_messages)
    and discussion.room_id = memory.room_id
    and message.recorded_at >= memory.covers_from and message.recorded_at <= memory.covers_through
);

-- 2. The ledger rows of the removed discussions and messages, and every scout turn.
delete from rooms.ai_turns
where trigger = 'scout_find'
  or discussion_id in (select discussion_id from v6_removed_discussions)
  or message_id in (select message_id from v6_removed_messages)
  or cause_message_id in (select message_id from v6_removed_messages);

-- 3. The removed discussions, their messages and what hangs on them.
update rooms.discussions
set origin_message_id = null, title_derived = false,
  title = case when title_derived then 'A topic from a message' else title end
where origin_message_id in (select message_id from v6_removed_messages);
delete from rooms.message_snippets where message_id in (select message_id from v6_removed_messages);
delete from rooms.message_useful where message_id in (select message_id from v6_removed_messages);
delete from rooms.post_votes where discussion_id in (select discussion_id from v6_removed_discussions);
delete from rooms.debate_votes where discussion_id in (select discussion_id from v6_removed_discussions);
delete from rooms.debates where discussion_id in (select discussion_id from v6_removed_discussions);
delete from rooms.typing_holds where discussion_id in (select discussion_id from v6_removed_discussions);
delete from rooms.messages where message_id in (select message_id from v6_removed_messages);
delete from rooms.discussions where discussion_id in (select discussion_id from v6_removed_discussions);

-- 4. The stars of the removed acts, and the constellations that depended on them.
delete from rooms.stars where act in ('daily_solved', 'launch_finished');
update rooms.stars star set constellation_no = ranked.no
from (
  select star_id,
    ((row_number() over (partition by room_id order by earned_at, star_id) - 1) / 7 + 1)::integer as no
  from rooms.stars
  where room_id in (select room_id from v6_star_rooms)
) ranked
where ranked.star_id = star.star_id and star.constellation_no <> ranked.no;
delete from rooms.constellation_votes vote
where vote.room_id in (select room_id from v6_star_rooms)
  and vote.no > (select count(*) / 7 from rooms.stars star where star.room_id = vote.room_id);
delete from rooms.constellations constellation
where constellation.room_id in (select room_id from v6_star_rooms)
  and constellation.no > (select count(*) / 7 from rooms.stars star where star.room_id = constellation.room_id);

-- 5. A moderator's memory text and the kits nobody approved.
delete from rooms.room_memory where source = 'moderator';
delete from rooms.room_identity where review_state <> 'approved';

-- The operator's counts of room faces read the backdrop tables and the review state: the view goes before them.
-- squawk-ignore ban-drop-view
drop view ops.room_faces;

-- The tables, each after the tables that point at it. Nothing is dropped with CASCADE: a foreign key or a view that was missed fails
-- the migration instead of vanishing.
-- squawk-ignore ban-drop-table
drop table rooms.launch_answers;
-- squawk-ignore ban-drop-table
drop table rooms.launch_players;
-- squawk-ignore ban-drop-table
drop table rooms.launches;
-- squawk-ignore ban-drop-table
drop table rooms.ritual_solves;
-- squawk-ignore ban-drop-table
drop table rooms.rituals;
-- squawk-ignore ban-drop-table
drop table rooms.poll_votes;
-- squawk-ignore ban-drop-table
drop table rooms.activities;
-- squawk-ignore ban-drop-table
drop table rooms.room_backdrops;
-- squawk-ignore ban-drop-table
drop table rooms.backdrop_attempts;
-- squawk-ignore ban-drop-table
drop table rooms.memory_edits;
-- squawk-ignore ban-drop-table
drop table rooms.scouts;

-- Discussions: no Today channel and no introduction any more.
-- squawk-ignore require-concurrent-index-deletion
drop index rooms.discussions_one_today;
-- squawk-ignore require-concurrent-index-deletion
drop index rooms.discussions_one_intro;
-- squawk-ignore ban-drop-constraint
alter table rooms.discussions drop constraint discussions_intro_check;
-- squawk-ignore ban-drop-column
alter table rooms.discussions drop column intro_inhabitant;
-- squawk-ignore ban-drop-constraint
alter table rooms.discussions drop constraint discussions_kind_check;
alter table rooms.discussions
  add constraint discussions_kind_check check (kind in ('general', 'topic', 'find')) not valid;
-- squawk-ignore constraint-missing-not-valid
alter table rooms.discussions validate constraint discussions_kind_check;

-- Members: the flair a member chose is gone with flair.
-- squawk-ignore ban-drop-column
alter table rooms.members drop column flair_choice;

-- Rooms: the residents' cast is the truth, and this list has not been read since 0071.
-- squawk-ignore ban-drop-column
alter table rooms.rooms drop column inhabitants;

-- Kits: nothing proposes or reviews one. The two unique indexes held one pending and one approved kit; they and the review columns
-- (and the unnamed checks over them) go, and the kit a room wears is its highest revision.
-- squawk-ignore require-concurrent-index-deletion
drop index rooms.room_identity_one_pending;
-- squawk-ignore require-concurrent-index-deletion
drop index rooms.room_identity_one_approved;
-- squawk-ignore ban-drop-column
alter table rooms.room_identity drop column review_state, drop column reviewed_at, drop column reviewed_by;

-- Room memory: only the residents' derived text is stored. The editor columns, their index and the check over them go.
-- squawk-ignore require-concurrent-index-deletion
drop index rooms.room_memory_editor;
-- squawk-ignore ban-drop-column
alter table rooms.room_memory drop column edited_by_account_id, drop column edited_at;
-- squawk-ignore ban-drop-constraint
alter table rooms.room_memory drop constraint room_memory_source_check;
alter table rooms.room_memory add constraint room_memory_source_check check (source = 'derived') not valid;
-- squawk-ignore constraint-missing-not-valid
alter table rooms.room_memory validate constraint room_memory_source_check;
-- A ready text read a window of messages; a stale one has none. (The fourth unnamed check of the table; it also let a moderator's text through.)
-- squawk-ignore ban-drop-constraint
alter table rooms.room_memory drop constraint room_memory_check3;
alter table rooms.room_memory
  add constraint room_memory_window_check check (
    (covers_from is null) = (covers_through is null) and (state = 'stale' or covers_through is not null)
  ) not valid;
-- squawk-ignore constraint-missing-not-valid
alter table rooms.room_memory validate constraint room_memory_window_check;

-- Stars: only a Useful answer and a closed debate earn one.
-- squawk-ignore ban-drop-constraint
alter table rooms.stars drop constraint stars_act_check;
alter table rooms.stars add constraint stars_act_check check (act in ('answer_useful', 'debate_closed')) not valid;
-- squawk-ignore constraint-missing-not-valid
alter table rooms.stars validate constraint stars_act_check;

-- Messages: no scout is an author. The shape check names the owner column, so every check that mentions a scout is dropped before
-- the column, and rebuilt without it afterwards.
-- squawk-ignore ban-drop-constraint
alter table rooms.messages drop constraint messages_shape_check;
-- squawk-ignore ban-drop-constraint
alter table rooms.messages drop constraint messages_agent_trigger_check;
-- squawk-ignore ban-drop-constraint
alter table rooms.messages drop constraint messages_trigger_ai_check;
-- squawk-ignore ban-drop-constraint
alter table rooms.messages drop constraint messages_author_kind_check;
-- squawk-ignore ban-drop-constraint
alter table rooms.messages drop constraint messages_trigger_check;
-- squawk-ignore require-concurrent-index-deletion
drop index rooms.messages_agent_owner;
-- squawk-ignore ban-drop-constraint
alter table rooms.messages drop constraint messages_agent_owner_fkey;
-- squawk-ignore ban-drop-column
alter table rooms.messages drop column agent_owner_account_id;

alter table rooms.messages
  add constraint messages_author_kind_check check (author_kind in ('person', 'ai')) not valid;
-- squawk-ignore constraint-missing-not-valid
alter table rooms.messages validate constraint messages_author_kind_check;
alter table rooms.messages
  add constraint messages_trigger_ai_check check (trigger is null or author_kind = 'ai') not valid;
-- squawk-ignore constraint-missing-not-valid
alter table rooms.messages validate constraint messages_trigger_ai_check;
alter table rooms.messages
  add constraint messages_trigger_check check (
    trigger in ('unanswered_question', 'overstated_claim', 'answer_overstated', 'feed_find', 'conversation_starter')
  ) not valid;
-- squawk-ignore constraint-missing-not-valid
alter table rooms.messages validate constraint messages_trigger_check;
alter table rooms.messages
  add constraint messages_shape_check check (
    (author_kind = 'person' and author_account_id is not null and command_id is not null
      and inhabitant is null and ai_kind is null
      and ((body_text is not null and asset_id is null and asset_revision is null and note is null and topic_discussion_id is null)
        or (body_text is null and asset_id is not null and asset_revision is not null and topic_discussion_id is null)
        or (body_text is null and asset_id is null and asset_revision is null and note is null and topic_discussion_id is not null)))
    or (author_kind = 'ai' and author_account_id is null and command_id is null
      and inhabitant is not null and ai_kind is not null
      and body_text is not null and asset_id is null and asset_revision is null and note is null and topic_discussion_id is null)
    or (author_kind = 'person' and author_account_id is null and command_id is null
      and inhabitant is null and ai_kind is null
      and body_text is null and asset_id is null and asset_revision is null and note is null and topic_discussion_id is null)
  ) not valid;
-- squawk-ignore constraint-missing-not-valid
alter table rooms.messages validate constraint messages_shape_check;

-- The ledger: no scout turn, no `scout_day` cap. A scout turn had no resident; every turn left has one, and this check says so
-- (the column stays nullable, as it is in the generated types).
-- squawk-ignore require-concurrent-index-deletion
drop index rooms.ai_turns_scout_finds;
-- squawk-ignore require-concurrent-index-deletion
drop index rooms.ai_turns_find_asset;
-- squawk-ignore ban-drop-constraint
alter table rooms.ai_turns drop constraint ai_turns_scout_check;
-- squawk-ignore ban-drop-constraint
alter table rooms.ai_turns drop constraint ai_turns_decision_check;
-- squawk-ignore ban-drop-constraint
alter table rooms.ai_turns drop constraint ai_turns_decided_by_check;
-- squawk-ignore ban-drop-constraint
alter table rooms.ai_turns drop constraint ai_turns_trigger_check;

alter table rooms.ai_turns
  add constraint ai_turns_trigger_check check (
    trigger in ('asked', 'unanswered_question', 'overstated_claim', 'answer_overstated', 'feed_find', 'memory_refresh',
      'conversation_starter')
  ) not valid;
-- squawk-ignore constraint-missing-not-valid
alter table rooms.ai_turns validate constraint ai_turns_trigger_check;
alter table rooms.ai_turns
  add constraint ai_turns_decided_by_check check (
    decided_by in ('asked_bounds', 'caps_clear', 'ratio', 'room_hour', 'room_day', 'resident_hour', 'person_hour', 'feed_day')
  ) not valid;
-- squawk-ignore constraint-missing-not-valid
alter table rooms.ai_turns validate constraint ai_turns_decided_by_check;
alter table rooms.ai_turns add constraint ai_turns_inhabitant_check check (inhabitant is not null) not valid;
-- squawk-ignore constraint-missing-not-valid
alter table rooms.ai_turns validate constraint ai_turns_inhabitant_check;
alter table rooms.ai_turns
  add constraint ai_turns_decision_check check (
    ((trigger = 'asked') = (command_id is not null))
    and ((trigger = 'asked') = (ask_kind is not null))
    and (trigger <> 'asked' or ((ask_kind = 'ask') = (cause_message_id is null)))
    -- A reply to a message names it; an ask, a find and a refresh do not need one.
    and (trigger in ('asked', 'feed_find', 'memory_refresh') or cause_message_id is not null)
    and (trigger not in ('feed_find', 'memory_refresh') or cause_message_id is null)
    and ((trigger = 'feed_find') = (find_asset_id is not null))
    -- A find has a discussion exactly when it was posted; a refresh never has one; every other turn always has one.
    and (trigger <> 'feed_find' or ((state = 'completed') = (discussion_id is not null)))
    and (trigger <> 'memory_refresh' or discussion_id is null)
    and (trigger in ('feed_find', 'memory_refresh') or discussion_id is not null)
    and (trigger <> 'asked' or decided_by = 'asked_bounds')
    and (trigger = 'asked' or decided_by <> 'asked_bounds')
    and (trigger not in ('feed_find', 'memory_refresh') or decided_by in ('caps_clear', 'room_hour', 'room_day', 'feed_day'))
    and ((state = 'refused') = (decided_by in ('ratio', 'room_hour', 'room_day', 'resident_hour', 'person_hour', 'feed_day')))
    and (state <> 'refused' or not dispatched)
    and ((held_kind is null) = (held_text is null))
    and (held_text is null or (dispatched and attempt_id is not null))
  ) not valid;
-- squawk-ignore constraint-missing-not-valid
alter table rooms.ai_turns validate constraint ai_turns_decision_check;

-- A room is shown an asset once: a find whose call was made or is being made holds it, however it ended.
-- Existing turn inventory is small; the transactional migrator cannot run CONCURRENTLY.
-- squawk-ignore require-concurrent-index-creation
create unique index ai_turns_find_asset on rooms.ai_turns(room_id, find_asset_id)
  where trigger = 'feed_find' and state <> 'refused' and (state <> 'failed' or dispatched);
