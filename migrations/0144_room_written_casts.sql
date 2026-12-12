-- #964 Rooms v6 PR 6: a room's residents are written per room, on four roles (#958, v6 5.4).
--
-- rooms.room_cast (owner: rooms, authoritative) is one row for each resident of a room. Until now a row was a role (`inhabitant`:
-- `explainer` or `skeptic`) and a name from a fixed catalogue. It becomes a resident:
--   resident_id: `r1`, `r2` or `r3`, stable for the life of the room and meaningful only inside it. Everything that named a resident by
--     its role now names it by this ID (messages, AI turns, mentions, notices, the away summary), and reads the role from the cast.
--   role: `explainer`, `skeptic`, `storyteller` or `connector`. Fixed behaviour and limits live in code; a room writes only the face.
--   name, voice, interests, colour: the face written for this room. The name is one word (2 to 16 letters in code; 2 to 16 characters
--     here, case-insensitively unique in the room); the voice one short sentence; one to four interests; the colour a word from the
--     wire contract's resident colours (code checks the words; the column only keeps a plain lower-case word).
--   written_by: who wrote the face: `library` (the two residents of the six library rooms, written by this migration), `operator` (an
--     operator command, for trying the engine before the room writer) or `room_writer` (the engine's room writer).
--   written_at: when it was written.
-- The six library rooms keep exactly their two residents: Nova (explainer, `r1`) and Halley (skeptic, `r2`). Every stored value that
-- named a role now names the ID this migration gives that role in its room (every existing room has an explainer as `r1` and a
-- skeptic as `r2`), so old messages still read with their names:
--   rooms.messages.inhabitant and rooms.ai_turns.inhabitant are renamed `resident_id` and rewritten (`explainer` to `r1`, `skeptic` to
--     `r2`); their old two-value checks go and an ID check replaces them; the index on a resident's finds follows the rename.
--   rooms.message_mentions.resident, notices.notices.actor_resident and rooms.summaries.resident are rewritten the same way
--     (`summaries.resident` was always `skeptic`; its check now takes an ID).
--   ops.room_turns shows `resident_id` where it showed `inhabitant`.
-- Query shapes: a room's cast in order (primary key by room, unique position); a resident by its ID (primary key); the resident of a role
--   in a room (unique on room and role); the newest find of a resident in a room (the index that was on `inhabitant`).
-- Locking: ACCESS EXCLUSIVE on rooms.room_cast, rooms.messages, rooms.ai_turns, rooms.message_mentions, rooms.summaries and
--   notices.notices for each ALTER and UPDATE, held to the end of the transaction. The cast is twelve rows; the other tables hold
--   only the rows people and residents have written so far on dev and live (a few thousand), and every statement is bounded by the 60 s
--   statement timeout. A lock that cannot be had in 5 s fails the migration instead of queueing behind a request. The new checks are
--   added `NOT VALID` and validated, as earlier migrations do.
-- Growth: no new table. A cast is two or three rows for an engine room and two for a library room.
-- Retention and erasure: unchanged. A cast names no account; a Clear keeps it with the room (a room is communication, D-042).
-- Rollout: NOT additive. The previous binary reads `inhabitant` and writes the two role words, which this migration renames and then
--   refuses. Stop the processes of the previous release, run the migration with the new binary and start it, as for 0071.
set local lock_timeout = '5s';
set local statement_timeout = '60s';

-- The cast. The two-value check and the primary key on the role go; the role keeps a unique key, so a room has one resident of a role.
-- squawk-ignore ban-drop-constraint
alter table rooms.room_cast drop constraint room_cast_inhabitant_check;
-- squawk-ignore ban-drop-constraint
alter table rooms.room_cast drop constraint room_cast_name_check;
-- squawk-ignore ban-drop-constraint
alter table rooms.room_cast drop constraint room_cast_pkey;
-- squawk-ignore renaming-column
alter table rooms.room_cast rename column inhabitant to role;
alter table rooms.room_cast
  add column resident_id text,
  add column voice text,
  add column interests text[],
  add column colour text,
  add column written_by text,
  add column written_at timestamptz;

-- The residents of the library rooms: Nova and Halley, written once, by the library.
update rooms.room_cast cast_row set
  resident_id = case cast_row.role when 'explainer' then 'r1' else 'r2' end,
  voice = case cast_row.role
    when 'explainer' then 'Explains an idea plainly, with one clear example.'
    else 'Politely asks what a strong claim rests on.'
  end,
  interests = case cast_row.role
    when 'explainer' then array['Plain explanations', 'Finds from the library', 'Where an idea comes from']
    else array['Strong claims', 'What the evidence says', 'Myths that stick']
  end,
  colour = case cast_row.role when 'explainer' then 'sun' else 'lilac' end,
  written_by = 'library',
  written_at = (select room.created_at from rooms.rooms room where room.room_id = cast_row.room_id);

-- The table is twelve rows, so setting the columns NOT NULL scans nothing that matters.
-- squawk-ignore adding-not-nullable-field
alter table rooms.room_cast alter column resident_id set not null;
-- squawk-ignore adding-not-nullable-field
alter table rooms.room_cast alter column voice set not null;
-- squawk-ignore adding-not-nullable-field
alter table rooms.room_cast alter column interests set not null;
-- squawk-ignore adding-not-nullable-field
alter table rooms.room_cast alter column colour set not null;
-- squawk-ignore adding-not-nullable-field
alter table rooms.room_cast alter column written_by set not null;
-- squawk-ignore adding-not-nullable-field
alter table rooms.room_cast alter column written_at set not null;

-- squawk-ignore constraint-missing-not-valid,adding-serial-primary-key-field
alter table rooms.room_cast add constraint room_cast_pkey primary key (room_id, resident_id);
alter table rooms.room_cast
  add constraint room_cast_resident_id_check check (resident_id ~ '^r[1-9]$') not valid,
  add constraint room_cast_role_check check (role in ('explainer', 'skeptic', 'storyteller', 'connector')) not valid,
  add constraint room_cast_name_check check (char_length(name) between 2 and 16) not valid,
  add constraint room_cast_voice_check check (char_length(voice) between 1 and 120) not valid,
  add constraint room_cast_interests_check check (cardinality(interests) between 1 and 4) not valid,
  add constraint room_cast_colour_check check (colour ~ '^[a-z]{3,12}$') not valid,
  add constraint room_cast_written_by_check check (written_by in ('library', 'operator', 'room_writer')) not valid;
-- squawk-ignore constraint-missing-not-valid
alter table rooms.room_cast validate constraint room_cast_resident_id_check;
-- squawk-ignore constraint-missing-not-valid
alter table rooms.room_cast validate constraint room_cast_role_check;
-- squawk-ignore constraint-missing-not-valid
alter table rooms.room_cast validate constraint room_cast_name_check;
-- squawk-ignore constraint-missing-not-valid
alter table rooms.room_cast validate constraint room_cast_voice_check;
-- squawk-ignore constraint-missing-not-valid
alter table rooms.room_cast validate constraint room_cast_interests_check;
-- squawk-ignore constraint-missing-not-valid
alter table rooms.room_cast validate constraint room_cast_colour_check;
-- squawk-ignore constraint-missing-not-valid
alter table rooms.room_cast validate constraint room_cast_written_by_check;
-- One resident of a role in a room, and a name once in a room whatever its case. The table is twelve rows, and the migrator runs in
-- one transaction, so these cannot be built concurrently.
-- squawk-ignore require-concurrent-index-creation
create unique index room_cast_role on rooms.room_cast(room_id, role);
-- squawk-ignore require-concurrent-index-creation
create unique index room_cast_name on rooms.room_cast(room_id, lower(name));

-- Messages: the author of an AI message is a resident of the room's cast.
-- squawk-ignore ban-drop-constraint
alter table rooms.messages drop constraint messages_inhabitant_check;
-- squawk-ignore renaming-column
alter table rooms.messages rename column inhabitant to resident_id;
update rooms.messages set resident_id = case resident_id when 'explainer' then 'r1' else 'r2' end where resident_id is not null;
alter table rooms.messages
  add constraint messages_resident_id_check check (resident_id is null or resident_id ~ '^r[1-9]$') not valid;
-- squawk-ignore constraint-missing-not-valid
alter table rooms.messages validate constraint messages_resident_id_check;

-- The ledger of AI turns: the resident a turn is for. The view that shows it is replaced below, because a view keeps the name of its column.
-- squawk-ignore ban-drop-view
drop view ops.room_turns;
-- squawk-ignore ban-drop-constraint
alter table rooms.ai_turns drop constraint ai_requests_inhabitant_check;
-- squawk-ignore renaming-column
alter table rooms.ai_turns rename column inhabitant to resident_id;
update rooms.ai_turns set resident_id = case resident_id when 'explainer' then 'r1' else 'r2' end where resident_id is not null;
alter table rooms.ai_turns
  add constraint ai_turns_resident_id_check check (resident_id is null or resident_id ~ '^r[1-9]$') not valid;
-- squawk-ignore constraint-missing-not-valid
alter table rooms.ai_turns validate constraint ai_turns_resident_id_check;
create view ops.room_turns as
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
  turn.ask_kind
from rooms.ai_turns as turn;
comment on view ops.room_turns is
  'AI turns of rooms, asked or unprompted: ids, trigger, the kind of ask, state, the cap that decided it and when. No message text, no person, no prompt.';

-- Mentions and notices that named a resident by its role now name it by its ID. Both columns are plain text of at most 40 characters.
update rooms.message_mentions set resident = case resident when 'explainer' then 'r1' else 'r2' end
  where target_kind = 'resident' and resident in ('explainer', 'skeptic');
update notices.notices set actor_resident = case actor_resident when 'explainer' then 'r1' else 'r2' end
  where actor_resident in ('explainer', 'skeptic');

-- The away summary: always the skeptic's, so `r2` in every existing room.
-- squawk-ignore ban-drop-constraint
alter table rooms.summaries drop constraint summaries_resident_check;
update rooms.summaries set resident = 'r2' where resident = 'skeptic';
alter table rooms.summaries add constraint summaries_resident_check check (resident ~ '^r[1-9]$') not valid;
-- squawk-ignore constraint-missing-not-valid
alter table rooms.summaries validate constraint summaries_resident_check;
