-- #965 Rooms v6 PR 7, review fixes: matching remembers the topics a person left or said "Not now" to, and who it considered last (#958, D-498).
--
-- matchmaker.avoided_topics (owner: matchmaker, authoritative). One row for each library topic a person is not to be matched on
--   (`topic_kind`, `topic_id`): the topic of an engine room they left or were removed from (`lifts_at` null: it never lifts), or the
--   topic of an invitation they answered "Not now" (`lifts_at` is then thirty days after the answer, `KS_MATCHMAKER_DECLINE_COOLDOWN_DAYS`).
--   A row that never lifts is never replaced by one that does. Until now matching read the left topics from the person's engine rooms
--   alone, so "never matched again on a topic you left" ended when the room was purged. The row names a topic and a time: no room, no
--   person, no reading and no reason. `noted_at` is when matching wrote it.
-- matchmaker.opt_ins (owner: matchmaker, authoritative) gains `last_considered_at`: when the nightly pool last read the person. The pool
--   reads at most 5,000 people a night and takes those considered longest ago first (never considered first), so over successive nights
--   everyone who is opted in is considered, and not always the same first 5,000 by universe ID. An operator's forced room does not set it.
--
-- Query shapes: a person's rows by `universe_id` (the primary key's leading column) when their own scope qualifies them; the pool's
--   order, opted-in universes by `last_considered_at nulls first, universe_id` (partial index `matchmaker_opt_ins_rotation`); the
--   nightly stamp, a batch update by `universe_id`.
-- Growth: at most one row for each topic a person has left or declined, and a person leaves a few rooms; cooldowns are deleted when
--   they lift (the next refresh of the person's inputs). One column on a table with a row for each opted-in universe.
-- Retention and erasure: keyed by `universe_id`, so a Clear and an account deletion delete the rows (the matchmaker's erasure lists the
--   table), and the person is matched afresh. Nothing here names an account.
-- Locking: ACCESS EXCLUSIVE on matchmaker.opt_ins for the ALTER, held to the end of the transaction. The table has a row for each opted-in
--   person, a handful on dev; a lock that cannot be had in 5 s fails the migration instead of queueing behind a request. The new table
--   is empty. Writes to the new table are made inside the person's own personal scope; the nightly stamp touches only the new column.
-- Rollout: additive. The previous binary neither reads nor writes the table or the column; it must not run next to the new one for
--   long, because it would not remember a left topic once its room was purged.
set local lock_timeout = '5s';
set local statement_timeout = '60s';

create table matchmaker.avoided_topics (
  universe_id uuid not null references identity.universes(id) on delete restrict,
  topic_kind text not null check (topic_kind in ('planet', 'system')),
  topic_id text not null check (char_length(topic_id) between 1 and 160),
  lifts_at timestamptz,
  noted_at timestamptz not null,
  primary key (universe_id, topic_kind, topic_id)
);

alter table matchmaker.opt_ins add column last_considered_at timestamptz;

-- The table is small, and the migrator runs in one transaction, so the index cannot be built concurrently.
-- squawk-ignore require-concurrent-index-creation
create index matchmaker_opt_ins_rotation on matchmaker.opt_ins (last_considered_at nulls first, universe_id) where enabled;
