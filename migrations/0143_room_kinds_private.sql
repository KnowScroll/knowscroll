-- #963 Rooms v6 PR 5a: a room's kind is its rule set, and people make private rooms (#958, D-051 replaced).
--
-- rooms.rooms (owner: rooms) gains `kind` ('engine', 'private', 'library'), `maker_account_id` and `invites_open`; its topic becomes
-- optional; its status gains `deleted`.
--   kind: what the room is, which decides its rules (who may join and invite, whether AI residents live there, who looks after it,
--     how many people it holds). The six public subject rooms that exist become `library`, so they behave as they did. Every rule
--     the code read from `join_rule` it now reads from the kind. `join_rule` stays for now and nothing reads it: 5b drops it.
--     The column is added with a default so the rows that exist are filled, and the default is dropped at once: a room is always
--     inserted with a kind.
--   maker_account_id: the person who looks after a private room. A private room has one (a CHECK says so), and no other kind does.
--     It is the one column that points a room at an account, so account deletion passes the role to the member who joined
--     earliest, or deletes the room when nobody is left. A deleted room may have none, because its maker may be gone.
--   invites_open: whether any member may invite a friend (the maker always may). On for every room; only a private room reads it.
--   topic_kind, topic_id: null for a private room, which has no topic. A CHECK says a library or engine room has both and a
--     private room has neither.
--   status: `deleted` hides the room from everyone and refuses every command. In 5a a room becomes deleted when its maker's last
--     co-member leaves and nobody is left; the maker's own delete and the job that purges a deleted room's rows come in 5b.
-- Query shapes: the rooms a person made and has not deleted, to count them against the limit of five (maker_account_id, partial
--   index); every existing shape by room ID or topic is unchanged.
-- Locking: ACCESS EXCLUSIVE on rooms.rooms for each ALTER, held to the end of the transaction. The table is a handful of rows on
--   dev and small on live, every statement is bounded by the 60 s statement timeout, and a lock that cannot be had in 5 s fails the
--   migration instead of queueing behind a request. The new CHECKs are added `NOT VALID` and then validated, as earlier
--   migrations do, so the validation never blocks writers for long.
-- Growth: one row per room, as before. A person makes at most five private rooms at a time (a setting).
-- Retention: a deleted room's rows are purged by the 5b job. Until then they stay and nothing reads them.
-- Erasure: `maker_account_id` names an account. Account deletion passes the role to the member who joined earliest, or deletes the
--   room and clears the column when nobody is left, in the rooms erasure declaration. A Clear keeps it (a room is communication).
-- Rollout: additive, except that the previous binary does not know the new kind and reads `topic_kind` as always present. Run the
--   migration with the new binary. `join_rule` and every other column stay byte for byte.
set local lock_timeout = '5s';
set local statement_timeout = '60s';

alter table rooms.rooms
  add column kind text not null default 'library' check (kind in ('engine', 'private', 'library')),
  add column invites_open boolean not null default true;
-- The foreign key checks the few rows there are against identity.accounts, and the column is empty for every room that exists.
-- squawk-ignore adding-foreign-key-constraint
alter table rooms.rooms add column maker_account_id uuid references identity.accounts(id) on delete restrict;
-- The default only filled the rows that exist; a room is always inserted with a kind from here on.
-- squawk-ignore ban-drop-default
alter table rooms.rooms alter column kind drop default;

-- A private room has no topic. The checks below say which kinds must have one.
-- squawk-ignore ban-drop-not-null
alter table rooms.rooms alter column topic_kind drop not null;
-- squawk-ignore ban-drop-not-null
alter table rooms.rooms alter column topic_id drop not null;

-- squawk-ignore ban-drop-constraint
alter table rooms.rooms drop constraint rooms_status_check;
alter table rooms.rooms
  add constraint rooms_status_check check (status in ('open', 'paused', 'closed', 'deleted')) not valid;
-- squawk-ignore constraint-missing-not-valid
alter table rooms.rooms validate constraint rooms_status_check;

alter table rooms.rooms
  add constraint rooms_maker_by_kind check (
    case when kind = 'private' then maker_account_id is not null or status = 'deleted' else maker_account_id is null end
  ) not valid;
-- squawk-ignore constraint-missing-not-valid
alter table rooms.rooms validate constraint rooms_maker_by_kind;

alter table rooms.rooms
  add constraint rooms_topic_by_kind check (
    case when kind = 'private' then topic_kind is null and topic_id is null else topic_kind is not null and topic_id is not null end
  ) not valid;
-- squawk-ignore constraint-missing-not-valid
alter table rooms.rooms validate constraint rooms_topic_by_kind;

-- The table is small, and the migrator runs in one transaction, so the index cannot be built concurrently.
-- squawk-ignore require-concurrent-index-creation
create index rooms_by_maker on rooms.rooms(maker_account_id) where maker_account_id is not null;
