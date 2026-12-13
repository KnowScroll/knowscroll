-- #960 Rooms v6 PR 2: replies, reactions and @mentions on the messages of a room's discussions, as in Talk (0075).
--
-- Owner: rooms. Everything here is authoritative; nothing is derived. A mention is stored, not found again at read time,
-- so a message keeps the people it named even after they leave the room, and a person who changes their handle is not
-- mentioned by their old one.
-- Query shapes: a page of messages reads each message's reply target by (discussion, sequence) and its reactions and mentions
-- by (discussion, sequence in a page); a person's own reactions and the mentions that name them are read by account (export,
-- erasure, the "Mentions you" tint). A reaction moves the message's change_sequence so the changes feed re-sends it (as 0075).
-- Locking: a reply, a reaction and the mentions are written under the same lock as a send (the discussion's row), after the
-- actor's gates. Counters stay atomic SQL increments.
-- Constraints: a reply names an earlier message of the same discussion (a composite foreign key, so a reply cannot point into
-- another discussion or room) and sits on a message a person wrote. A reaction is one of five kinds, at most one per person,
-- kind and message (the primary key), which is what makes add and remove idempotent. A mention names exactly one target of its
-- kind, starts at a distinct place in the text (the primary key) and is at most 41 characters (the `@` and 40).
-- Growth: at most five kinds for each member of a room per message; at most ten mentions per message (enforced by the use case).
-- Retention: kept until the account is deleted, or the message it sits on is tombstoned. A mention of a person who has left the
-- room stays: it is part of what the author wrote. Clear keeps all of it (a room is explicit communication, D-042).
-- Erasure: deleting an account removes its reactions, the mentions that name it and the reactions and mentions on its own
-- messages, advances the change number of every other message that lost one so catch-up replaces it, and clears the reply
-- pointer of its tombstoned messages.
-- Rollout: additive. The new column is nullable, so the previous binary keeps working.
set local lock_timeout = '5s';
set local statement_timeout = '60s';

alter table rooms.messages add column reply_to_sequence bigint;
-- Messages are few and the new constraints only touch the new column, so validating them inside this transaction blocks nothing
-- real (the squawk-ignore comments say so, as in 0075).
alter table rooms.messages
  add constraint messages_reply_target foreign key (discussion_id, reply_to_sequence)
    references rooms.messages(discussion_id, sequence) on delete restrict not valid,
  add constraint messages_reply_before check (reply_to_sequence is null or reply_to_sequence < sequence) not valid,
  add constraint messages_reply_has_author check (
    reply_to_sequence is null or (author_kind = 'person' and author_account_id is not null)
  ) not valid;
-- squawk-ignore constraint-missing-not-valid
alter table rooms.messages validate constraint messages_reply_target;
-- squawk-ignore constraint-missing-not-valid
alter table rooms.messages validate constraint messages_reply_before;
-- squawk-ignore constraint-missing-not-valid
alter table rooms.messages validate constraint messages_reply_has_author;

create table rooms.message_reactions (
  discussion_id uuid not null,
  message_sequence bigint not null check (message_sequence between 1 and 9007199254740991),
  account_id uuid not null references identity.accounts(id) on delete restrict,
  kind text not null check (kind in ('spark', 'mind_blown', 'ha', 'heart', 'question')),
  reacted_at timestamptz not null,
  primary key (discussion_id, message_sequence, account_id, kind),
  foreign key (discussion_id, message_sequence)
    references rooms.messages(discussion_id, sequence) on delete restrict
);
create index message_reactions_account on rooms.message_reactions(account_id);

create table rooms.message_mentions (
  discussion_id uuid not null,
  message_sequence bigint not null check (message_sequence between 1 and 9007199254740991),
  -- Where the `@` is in the stored text, and how long `@` and the name are together, in UTF-16 code units.
  start_at integer not null check (start_at >= 0),
  length integer not null check (length between 2 and 41),
  target_kind text not null check (target_kind in ('person', 'resident')),
  account_id uuid references identity.accounts(id) on delete restrict,
  resident text check (char_length(resident) between 1 and 40),
  primary key (discussion_id, message_sequence, start_at),
  foreign key (discussion_id, message_sequence)
    references rooms.messages(discussion_id, sequence) on delete restrict,
  check (
    (target_kind = 'person' and account_id is not null and resident is null)
    or (target_kind = 'resident' and account_id is null and resident is not null)
  )
);
create index message_mentions_account on rooms.message_mentions(account_id);
