-- #961 Rooms v6 PR 3: where each member has read to in each discussion of a room, so the channel list can show which rows have
-- something new (a red dot).
--
-- Owner: rooms. Authoritative: the mark is the member's own and nothing is derived from it. It holds a message number and a time, never
-- words. A row is written only by its member's own "I looked at this" command, and read only for that member.
-- Query shapes: the marks of one member over the few discussions a channel list names (primary key: discussion, account); the latest
-- mark of one member over a room's Feed posts (the Feed has no single sequence, so its mark is the latest `read_at` among the posts);
-- every mark of an account (export, erasure, leaving a room).
-- Locking: written under the room's shared lock after the member's gates, as a presence beat is; a mark only moves forward, by one
-- atomic upsert, so two devices of one member never move it back.
-- Constraints: one row for each member and discussion (the primary key), so a repeat is the same row; the number is never negative and
-- is kept below the discussion's newest message by the use case, so a mark cannot cover a message that does not exist yet.
-- Growth: at most one row for each member for each discussion they opened; a discussion goes with its room.
-- Retention: kept while the member is in the room. Leaving a room or being removed deletes the member's marks in it (a person who comes
-- back starts fresh), and so does deleting the account. Clear keeps them as it keeps the room (explicit communication, D-042); the
-- row holds no reading of the library.
-- Erasure: account-keyed, deleted with the account. The data export leaves it out: it is private bookkeeping that holds no words.
-- Rollout: additive. A new table; the previous binary does not know it and shows no dot.
set local lock_timeout = '5s';
set local statement_timeout = '60s';

create table rooms.discussion_reads (
  discussion_id uuid not null references rooms.discussions(discussion_id) on delete restrict,
  account_id uuid not null references identity.accounts(id) on delete restrict,
  read_through_sequence bigint not null check (read_through_sequence between 0 and 9007199254740991),
  read_at timestamptz not null,
  primary key (discussion_id, account_id)
);
create index discussion_reads_account on rooms.discussion_reads(account_id);
