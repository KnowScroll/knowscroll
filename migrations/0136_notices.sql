-- #962 Rooms v6 PR 4: in-app notices, and what each member wants to be told about a room.
--
-- notices.notices (owner: notices). One row per notice a person has been left: someone mentioned them in a room (`mention`), a match
-- invited them (`match_invite`, later) or someone joined a room they follow closely (`member_joined`, later). A notice holds no message
-- text: a mention names where the message sits (room, discussion, message number) and who wrote it, and the read joins the words that
-- are there now, so a message that was hidden or deleted drops out of the list and the count by itself. It is never push and never email.
-- Query shapes: a person's notices newest first, a page at a time (account, created time, notice ID); the person's unread ones, in
-- each room, newest first, for the badge of Talk's room list and for marking a room read (account, read time, created time); every
-- notice whose actor is an account (account deletion).
-- Locking: written in the same transaction as the message that caused it, after the room's lock and the message rows; the recipient's
-- inbox revision is bumped last, in canonical account order (see the rooms README). Reading and marking take no lock but the caller's.
-- Constraints: a mention names the discussion and message it sits on and exactly one actor (a person's account or a room's resident);
-- the other kinds name a room and may have no message. `room_id` is not a foreign key: a notice is a pointer and the room module
-- decides what a pointer still means.
-- Growth: at most ten mentions per message (the message stores ten), so at most ten notices per message; the read keeps to a page.
-- Retention: kept until the account is deleted, or the account that caused the notice is. Clear keeps them (a notice is communication
-- from other people, like a room, D-042).
-- Erasure: account-keyed. Account deletion deletes the person's notices and every notice whose actor is that account. The export holds
-- the kind, the day and whether it was read; it names neither the room nor the other person.
-- Rollout: additive. A new schema and table, and one column with a default on rooms.members: the previous binary neither reads nor
-- writes either and keeps working.
--
-- rooms.members.notify (owner: rooms). What the member wants to be told about this room inside the app: every message (`all`), only a
-- message that names them (`mentions`, the default) or nothing (`off`). It is the member's own and private. A person who comes back
-- to a room keeps it, as they keep their AI level.
set local lock_timeout = '5s';
set local statement_timeout = '60s';

create schema notices;

create table notices.notices (
  notice_id uuid primary key,
  account_id uuid not null references identity.accounts(id) on delete restrict,
  kind text not null check (kind in ('mention', 'match_invite', 'member_joined')),
  room_id uuid not null,
  discussion_id uuid,
  message_sequence bigint check (message_sequence between 1 and 9007199254740991),
  actor_account_id uuid references identity.accounts(id) on delete restrict,
  actor_resident text check (char_length(actor_resident) between 1 and 40),
  created_at timestamptz not null,
  read_at timestamptz,
  check (actor_account_id is null or actor_resident is null),
  check (
    kind <> 'mention'
    or (discussion_id is not null and message_sequence is not null and (actor_account_id is not null or actor_resident is not null))
  )
);
create index notices_by_account_newest on notices.notices(account_id, created_at desc, notice_id desc);
create index notices_by_account_unread on notices.notices(account_id, read_at, created_at desc);
create index notices_by_actor on notices.notices(actor_account_id) where actor_account_id is not null;

alter table rooms.members
  add column notify text not null default 'mentions' check (notify in ('all', 'mentions', 'off'));
