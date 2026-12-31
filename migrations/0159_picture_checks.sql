-- #1124 Content: what the making of a Scroll said about its own pictures (D-526).
--
-- Owner: content. When a `scroll-document.v4` is made, its pictures are looked at and each gets a verdict. The verdicts help the making to
-- mend its pictures. What is left at the end is kept here for the person who reviews the Scroll. No release, automatic or by hand, reads it.
-- Query shape: one row by its whole key, when an operator opens a held revision.
-- Locking: written once in the transaction that stores the revision, under the asset's admission lock. Read without a lock.
-- Growth: one row for each made revision, about 3 KB, at most 24 verdicts.
-- Retention: as long as the revision.
-- Erasure: none. It holds no person's data, as the rest of content.
-- Rollout: additive. A revision without a row was not made by the story steps, and its review shows no verdicts.
set local lock_timeout = '5s';
set local statement_timeout = '60s';

create table content.picture_checks (
  asset_id uuid not null,
  revision integer not null,
  checker_version text not null check (char_length(checker_version) between 1 and 64),
  -- {"p1": {"verdict": "good", "why": "", "do": ""}}
  verdicts jsonb not null check (jsonb_typeof(verdicts) = 'object' and octet_length(verdicts::text) <= 65536),
  primary key (asset_id, revision),
  constraint picture_checks_revision_fkey foreign key (asset_id, revision)
    references content.asset_revisions (asset_id, revision) on delete cascade
);
