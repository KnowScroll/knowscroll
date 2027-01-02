-- #1124 Content: where the paragraphs of an earlier revision of a Scroll are told in a later one (D-527).
--
-- Owner: content. Derived from the two documents and their evidence when the later revision is stored, and never changed after that, as the
-- revisions are not.
-- What a person points at in a Scroll (a shared moment, a kept place, a question, a link) names a paragraph of one revision. When another
-- revision takes its place, this row says which paragraph tells the same thing now, or null when none does.
-- Query shapes: one row by its whole key (an old moment or place on the revision served now), and every row of one later revision (the old
-- ids that are sent with the document). The primary key serves both.
-- Locking: written once in the transaction that stores the revision, under the asset's admission lock. Read without a lock.
-- Growth: one row for each earlier revision of an asset at each new one: a few per Scroll. At most 512 entries a row, in practice under 40.
-- Retention: as long as the later revision. An earlier revision may be deleted before it: what people shared of it still finds its place,
-- so from_revision has no foreign key.
-- Erasure: none. It holds no person's data, as the rest of content.
-- Rollout: additive. A revision stored before this has no row, and an old id of it opens the Scroll at its start. An older process that
-- stores a revision writes no row, with the same effect.
set local lock_timeout = '5s';
set local statement_timeout = '60s';

create table content.paragraph_maps (
  asset_id uuid not null,
  revision integer not null,
  from_revision integer not null check (from_revision >= 1),
  -- {"old paragraph id": "new paragraph id" or null}
  places jsonb not null check (jsonb_typeof(places) = 'object' and octet_length(places::text) <= 65536),
  primary key (asset_id, revision, from_revision),
  constraint paragraph_maps_forward check (from_revision < revision),
  constraint paragraph_maps_revision_fkey foreign key (asset_id, revision)
    references content.asset_revisions (asset_id, revision) on delete cascade
);
