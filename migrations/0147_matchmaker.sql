-- #965 Rooms v6 PR 7: the matchmaker's opt-in, what matching reads of a person, and the invitations it sends.
--
-- matchmaker.opt_ins (owner: matchmaker, authoritative). One row for each universe that has said something about matching: whether the
-- person wants to be matched into engine rooms (`enabled`, off until they say so), whether they are told when they are matched
-- (`notify_match`, on by default; it is the "Tell me when I'm matched" switch and applies to every room), when either last changed
-- and when what matching reads of them is next refreshed (`next_check_at`, null while they are off). Turning matching off stops new
-- invitations and leaves every room as it is.
-- matchmaker.inputs (owner: matchmaker, derived, disposable). One row for each opted-in universe: a copy of the library topics of the
-- person's factual planets (`planet_keys`) and the library systems of their factual stars (`system_keys`), refreshed from their own
-- Geography inside their own personal scope while their reading is recorded, and the time of that refresh. It is what the nightly match
-- reads and nothing else; no module but matchmaker reads it, and no answer to any client carries it (the wall test in
-- `modules/matchmaker/wall.test.ts`). Deleted when matching is turned off.
-- matchmaker.invites (owner: matchmaker, authoritative). One row for each person a room was written for: the room (a plain ID, as a
-- notice points at one: Rooms decides what it still means), the person and their universe, when it was sent, when it lapses (three
-- days), and their answer (`yes` or `no`) with its time. It holds no reason and no reading.
--
-- Query shapes: the opted-in universes whose refresh is due, oldest first (partial index `matchmaker_opt_ins_due`); the pool of
-- opted-in universes with fresh inputs (a join on `universe_id`, both primary keys); a person's waiting invitations, to count them
-- against the limit of three rooms and to show them (`matchmaker_invites_waiting`); a room's invitations, for its yes count and for
-- expiring it (`matchmaker_invites_by_room`); every row of a universe, for erasure.
-- Constraints: one invitation for each person and room; an answer and its time come together; an invitation lapses after it was sent.
-- Growth: one row of each of the first two for each universe at most, so no more than the number of people; the keys are at most 200
-- of each kind (a map holds at most 1000 places). Invitations: a few for each person for each night they are matched; at most three
-- rooms at a time, so a handful of waiting ones.
-- Retention: opt-in until the person's Clear or the account is deleted; inputs refreshed about every twenty hours while opted in and
-- deleted when matching is turned off; an invitation until its room is purged or the person's Clear, whichever is first.
-- Erasure: all three are keyed by `universe_id`, so a Clear and an account deletion delete them, and a Clear therefore cancels a
-- person's waiting invitations. Room membership is Rooms' and survives a Clear, as rooms do.
-- Locking: every write is made inside the person's own personal scope (the personal root first); the nightly pool read takes no lock.
-- Rollout: additive. A new schema and three new tables; the previous binary neither reads nor writes them.
set local lock_timeout = '5s';
set local statement_timeout = '60s';

create schema matchmaker;

create table matchmaker.opt_ins (
  universe_id uuid primary key references identity.universes(id) on delete restrict,
  account_id uuid not null references identity.accounts(id) on delete restrict,
  enabled boolean not null default false,
  notify_match boolean not null default true,
  changed_at timestamptz not null,
  next_check_at timestamptz
);
create index matchmaker_opt_ins_due on matchmaker.opt_ins (next_check_at) where enabled and next_check_at is not null;
create index matchmaker_opt_ins_by_account on matchmaker.opt_ins (account_id);

create table matchmaker.inputs (
  universe_id uuid primary key references identity.universes(id) on delete restrict,
  planet_keys text[] not null,
  system_keys text[] not null,
  refreshed_at timestamptz not null,
  check (cardinality(planet_keys) <= 200 and cardinality(system_keys) <= 200)
);

create table matchmaker.invites (
  invite_id uuid primary key,
  room_id uuid not null,
  account_id uuid not null references identity.accounts(id) on delete restrict,
  universe_id uuid not null references identity.universes(id) on delete restrict,
  sent_at timestamptz not null,
  expires_at timestamptz not null,
  answer text check (answer in ('yes', 'no')),
  answered_at timestamptz,
  unique (room_id, account_id),
  check (expires_at > sent_at),
  check ((answer is null) = (answered_at is null))
);
create index matchmaker_invites_waiting on matchmaker.invites (account_id, expires_at) where answer is null;
create index matchmaker_invites_by_room on matchmaker.invites (room_id);
create index matchmaker_invites_by_universe on matchmaker.invites (universe_id);
