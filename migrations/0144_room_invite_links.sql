-- #963 Rooms v6 PR 5b: invite links for private rooms, the stored join rule is let go, and a deleted room records when it was deleted
-- (#958, D-495).
--
-- rooms.invite_links (owner: rooms, authoritative): one row for each link a member made to let a friend, or a friend of a friend, into a
-- private room. A link is a bearer secret `ksri_` + 43 characters; only its SHA-256 is stored, and the secret is shown once, when it is
-- made. `link_id` names a link in answers (never the secret). `created_by_account_id` is the member who made it: the person a new
-- member gets a friend request to, and the one whose leaving or deleting their account ends it. `expires_at` is fixed when the link is
-- made (`KS_ROOMS_INVITE_LINK_DAYS`, seven by default); whether a link has expired is decided at read time against it, nothing sweeps
-- it. `revoked_at` is set when the link is replaced by a newer one, taken back, or its maker leaves.
--   One active link for each member of a room: the partial unique index on `(room_id, created_by_account_id) where revoked_at is null`.
--   Making a new link revokes the same member's old one first, in the same transaction, whether or not it had expired; other members'
--   links are left alone. The room's maker takes back every link of the room at once, and any other member only their own.
--   rooms.rooms.join_rule: no longer required, and not yet dropped. Nothing has read it since 0143 (every rule reads from the room's
--   kind) and the code no longer writes it, but a binary of the previous release that is still running during a deploy inserts it when it
--   makes a room, and a dropped column would fail that insert. It stays, nullable and unread, until PR 9 (#967) drops it.
--   rooms.rooms.deleted_at: when the room was deleted (null while it is not, and for a room deleted before this migration). The sweep of
--   deleted rooms picks the longest-deleted first (`coalesce(deleted_at, created_at)`), so a room that cannot be purged does not hold
--   the rooms deleted after it back. Every code path that deletes a room sets it. A room's deletion is a fact about the room, no
--   person: it names nobody and is removed with the room.
-- Query shapes: resolve or join by the secret's hash (unique index); the room's active links, to count, replace or revoke them (the
--   partial unique index, whose first column is the room); the links of a room, to purge them (`invite_links_by_room`); the links a
--   person made, to end them when they leave or delete their account (`invite_links_by_creator`); the deleted rooms, oldest first, for
--   the sweep (`rooms_deleted_by_age`, partial: only a deleted room is in it, and a deleted room is rare and short-lived).
-- Growth: a member has at most one active link in a room, and the ended ones of the last 30 days stay (making a link deletes older ended
--   ones); a room holds at most 100 people, so at most 100 active links. The rows go with the room.
-- Retention: an ended link is kept 30 days so a person who holds its secret is told it ended and not that it never was. The 30 days are
--   counted from the time it ended: `revoked_at`, or `expires_at` when it ran out.
-- Erasure: `created_by_account_id` names an account. Account deletion deletes the person's links (a room is communication and goes on,
--   its link does not); a Clear keeps them, as it keeps the room.
-- Locking: ACCESS EXCLUSIVE on rooms.rooms for the two column changes and the index (a plain CREATE INDEX blocks writes), held to the end
--   of the transaction. The table is a handful of rows on dev and small on live; a lock that cannot be had in 5 s fails the migration
--   instead of queueing behind a request. The new table is empty.
-- Rollout: additive. The previous binary still inserts `join_rule` (now allowed to be null) and does not know `deleted_at`, which is
--   nullable and so needs no value from it. A room the previous binary deletes has no `deleted_at` and sorts by its creation, which
--   is only an order for the sweep. Run the migration with the new binary, as for 0143.
set local lock_timeout = '5s';
set local statement_timeout = '60s';

create table rooms.invite_links (
  link_id uuid primary key,
  room_id uuid not null references rooms.rooms(room_id) on delete restrict,
  token_hash bytea not null unique check (octet_length(token_hash) = 32),
  created_by_account_id uuid not null references identity.accounts(id) on delete restrict,
  created_at timestamptz not null,
  expires_at timestamptz not null,
  revoked_at timestamptz,
  check (expires_at > created_at),
  check (revoked_at is null or revoked_at >= created_at)
);

-- The table is new and empty, and the migrator runs in one transaction, so the indexes cannot be built concurrently.
-- squawk-ignore require-concurrent-index-creation
create unique index invite_links_one_active on rooms.invite_links(room_id, created_by_account_id) where revoked_at is null;
-- squawk-ignore require-concurrent-index-creation
create index invite_links_by_room on rooms.invite_links(room_id);
-- squawk-ignore require-concurrent-index-creation
create index invite_links_by_creator on rooms.invite_links(created_by_account_id);

-- PR 9 (#967) drops the column; until then nothing reads or writes it. Allowing null breaks no client: the previous binary still inserts a value.
-- squawk-ignore ban-drop-not-null
alter table rooms.rooms alter column join_rule drop not null;

alter table rooms.rooms add column deleted_at timestamptz;

-- A handful of rows, and the migrator runs in one transaction, so the index cannot be built concurrently.
-- squawk-ignore require-concurrent-index-creation
create index rooms_deleted_by_age on rooms.rooms ((coalesce(deleted_at, created_at)), room_id) where status = 'deleted';
