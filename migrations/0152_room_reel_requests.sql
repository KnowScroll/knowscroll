-- #966 Rooms v6 PR 8: "Make it a Reel", a queue in front of cutroom-v2, and the cards it posts (#958, D-500).
--
-- rooms.reel_requests (owner: rooms, authoritative): one row for each ask for a Reel that needs the engine. A member asks, in one room, for
-- a Reel of the library Scroll that one message of a discussion shows; a Reel the library already holds is posted at once and writes no
-- row. `recipe_key` is the library recipe of that Scroll: the world has one live request (state `queued` or `making`) for a recipe at a
-- time, and a second ask for it, in this room or another, joins it (`joined`): it has a row of its own, copies the first row's state
-- and attempt, and costs the engine nothing. `state`: `queued` (waiting for the engine, oldest first), `making` (cutroom-v2 has the job,
-- `attempt_id` names the attempt in content.cutroom_v2_attempts), `ready` (the Reel exists, `reel_asset_id` names it and a card was posted),
-- `failed` (the job failed, its cut did not pass, or it ran out of patience in the queue), `refused` (cutroom-v2's own rules turned the Scroll
-- away: too few facts, no twin; or the recipe's job ended after the engine ran earlier the same day). A `refused` row counts against nothing.
-- A `failed` row counts against the three limits exactly when `engine_ran`: cutroom-v2 had finished its job when it closed, so it was paid
-- for, and the same recipe is not asked for again from a room for the rest of that UTC day (`updated_at` is when it closed). `failure_code`
-- is a plain word that says which, for the operator: never shown. `day` is the UTC day of the ask, which the three daily limits count by.
-- `account_id` is who asked: null once their account is deleted. `room_id`, `discussion_id` and `message_id` are null together once the
-- room is purged while the request's attempt is still open: the job is cutroom-v2's and is followed to its end, the Reel is published to the
-- library and no card is posted, and the row keeps counting against the day's limits until it settles.
--   rooms.messages gains the author kind `system` and two columns. A system message is a card the queue posted into a discussion
--   (`reel_card`): `ready` (asset = the Reel) or `failed` (asset = the Scroll that could not be made). It has no author, no words and no
--   command. A failed card is `failed` (the job never reached the engine: "Nothing was used up") or `failed_after_run` (the engine ran and
--   the Reel did not pass its check). `reel_asked_by` is the account that asked, read as "<Name> asked for the Reel" only while that
--   account has a profile, is in the room and is not blocked by the reader; it is null after the account is deleted.
-- Query shapes: the queue's oldest `queued` row and the live rows by recipe (`reel_requests_live`, partial on state, ordered by creation);
--   the three limits, counted by person and day, by room and day, and by day alone (`reel_requests_by_account`, `reel_requests_by_room`,
--   `reel_requests_by_day`); a message's own requests, to show a card's state (`reel_requests_by_message`); a room's rows, to purge them
--   (`reel_requests_by_room`); the rows of an account, to delete or let go of them (`reel_requests_by_account`). A Reel card in a discussion,
--   to post none twice (`messages_reel_cards`, partial).
-- Growth: at most the world's daily limit (20 on dev) of engine requests a day, and each joiner adds a row; the rows are kept as the record
--   of what a room asked for, and go with the room. A world without cutroom-v2 never writes one.
-- Retention: kept while the room lives. A room's purge deletes them before its messages, except a request whose attempt is open
--   (`queued` or `making` with an `attempt_id`): that one loses its room, discussion and message and stays until the attempt closes.
-- Erasure: `account_id` and `reel_asked_by` name an account. Account deletion deletes the person's requests that never reached the engine
--   (`queued`, `refused`, and `failed` with no attempt) and sets `account_id` to null on the rest, so the room's Reel still posts; it also
--   sets `reel_asked_by` to null. A Clear keeps them: a room is communication, and a request holds no reading.
-- Locking: ACCESS EXCLUSIVE on rooms.messages for the column and check changes, held to the end of the transaction. The table holds the
--   messages of a few rooms on dev and live; every new check is added NOT VALID and validated, as earlier migrations do, and a lock that
--   cannot be had in 5 s fails the migration instead of queueing behind a request. The new table is empty.
-- Rollout: additive in what it stores, but the message shape check is replaced: a binary of the previous release reads a `system`
--   message as an author it does not know, and its messages reads would refuse it. Run the migration with the new binary and start it
--   together with the API, as for 0139 and 0145; no `system` message exists until the first Reel is asked for.
set local lock_timeout = '5s';
set local statement_timeout = '60s';

create table rooms.reel_requests (
  request_id uuid primary key,
  room_id uuid references rooms.rooms(room_id) on delete restrict,
  discussion_id uuid references rooms.discussions(discussion_id) on delete restrict,
  message_id uuid references rooms.messages(message_id) on delete restrict,
  account_id uuid references identity.accounts(id) on delete restrict,
  scroll_asset_id uuid not null,
  scroll_revision integer not null,
  recipe_key text not null check (char_length(recipe_key) between 1 and 80),
  state text not null check (state in ('queued', 'making', 'ready', 'failed', 'refused')),
  joined boolean not null default false,
  engine_ran boolean not null default false,
  attempt_id uuid,
  reel_asset_id uuid,
  reel_asset_revision integer,
  failure_code text check (failure_code is null or char_length(failure_code) between 1 and 40),
  day date not null,
  created_at timestamptz not null,
  updated_at timestamptz not null,
  foreign key (scroll_asset_id, scroll_revision) references content.asset_revisions(asset_id, revision) on delete restrict,
  foreign key (reel_asset_id, reel_asset_revision) references content.asset_revisions(asset_id, revision) on delete restrict,
  check ((reel_asset_id is null) = (reel_asset_revision is null)),
  check ((room_id is null) = (discussion_id is null) and (room_id is null) = (message_id is null)),
  check (not engine_ran or state = 'failed'),
  check (state <> 'ready' or reel_asset_id is not null),
  check (state in ('ready', 'failed', 'refused') or failure_code is null),
  check (updated_at >= created_at)
);

-- The table is new and empty, and the migrator runs in one transaction, so the indexes cannot be built concurrently.
-- squawk-ignore require-concurrent-index-creation
create index reel_requests_live on rooms.reel_requests(created_at, request_id) where state in ('queued', 'making');
-- squawk-ignore require-concurrent-index-creation
create index reel_requests_by_account on rooms.reel_requests(account_id, day) where account_id is not null;
-- squawk-ignore require-concurrent-index-creation
create index reel_requests_by_room on rooms.reel_requests(room_id, day);
-- squawk-ignore require-concurrent-index-creation
create index reel_requests_by_day on rooms.reel_requests(day);
-- squawk-ignore require-concurrent-index-creation
create index reel_requests_by_message on rooms.reel_requests(message_id);
-- A recipe that failed after the engine ran, by the day it closed: the same-day refusal and the limits' count.
-- squawk-ignore require-concurrent-index-creation
create index reel_requests_failed_ran on rooms.reel_requests(recipe_key, updated_at) where state = 'failed' and engine_ran;

-- Messages: a card the queue posted has the author kind `system`. The checks that name the author kind are rebuilt around it; every
-- existing row is a person's or a resident's, so each rebuilt check holds for all of them.
-- squawk-ignore ban-drop-constraint
alter table rooms.messages drop constraint messages_author_kind_check;
-- squawk-ignore ban-drop-constraint
alter table rooms.messages drop constraint messages_shape_check;
alter table rooms.messages add column reel_card text;
alter table rooms.messages add column reel_asked_by uuid;
-- The columns are new and null for every existing row, so the constraints hold for all of them.
-- squawk-ignore adding-foreign-key-constraint
alter table rooms.messages
  add constraint messages_reel_asked_by_fkey foreign key (reel_asked_by) references identity.accounts(id) on delete restrict not valid;
-- squawk-ignore constraint-missing-not-valid
alter table rooms.messages validate constraint messages_reel_asked_by_fkey;
alter table rooms.messages
  add constraint messages_author_kind_check check (author_kind in ('person', 'ai', 'system')) not valid;
-- squawk-ignore constraint-missing-not-valid
alter table rooms.messages validate constraint messages_author_kind_check;
alter table rooms.messages
  add constraint messages_reel_card_check check (
    (author_kind = 'system') = (reel_card is not null)
    and (reel_card is null or reel_card in ('ready', 'failed', 'failed_after_run'))
    and (reel_asked_by is null or author_kind = 'system')
  ) not valid;
-- squawk-ignore constraint-missing-not-valid
alter table rooms.messages validate constraint messages_reel_card_check;
alter table rooms.messages
  add constraint messages_shape_check check (
    (author_kind = 'person' and author_account_id is not null and command_id is not null
      and resident_id is null and ai_kind is null
      and ((body_text is not null and asset_id is null and asset_revision is null and note is null and topic_discussion_id is null)
        or (body_text is null and asset_id is not null and asset_revision is not null and topic_discussion_id is null)
        or (body_text is null and asset_id is null and asset_revision is null and note is null and topic_discussion_id is not null)))
    or (author_kind = 'ai' and author_account_id is null and command_id is null
      and resident_id is not null and ai_kind is not null
      and body_text is not null and asset_id is null and asset_revision is null and note is null and topic_discussion_id is null)
    or (author_kind = 'person' and author_account_id is null and command_id is null
      and resident_id is null and ai_kind is null
      and body_text is null and asset_id is null and asset_revision is null and note is null and topic_discussion_id is null)
    or (author_kind = 'system' and author_account_id is null and command_id is null
      and resident_id is null and ai_kind is null
      and body_text is null and asset_id is not null and asset_revision is not null and note is null and topic_discussion_id is null)
  ) not valid;
-- squawk-ignore constraint-missing-not-valid
alter table rooms.messages validate constraint messages_shape_check;

-- The table of messages is small, and the migrator runs in one transaction, so the index cannot be built concurrently.
-- squawk-ignore require-concurrent-index-creation
create index messages_reel_cards on rooms.messages(discussion_id, asset_id) where author_kind = 'system';
