-- #1130 Content: the picture a public link of a Scroll shows in other apps (D-533).
--
-- Owner: content. When a `scroll-document.v4` is made, its cover is photographed once more, wide and with its title, and kept with the revision.
-- Query shape: one row by its whole key, when a link page is drawn (does it exist) and when an app fetches the picture.
-- Locking: written once in the transaction that stores the revision, under the asset's admission lock. Read without a lock.
-- Growth: one row for each made revision, about 80 KB, at most 1 MB.
-- Retention: as long as the revision. Who may see it is decided by the link at each request, so a withdrawn Scroll shows none.
-- Erasure: none. It holds no person's data, as the rest of content.
-- Rollout: additive. A revision without a row has a link page without a picture, as before.
set local lock_timeout = '5s';
set local statement_timeout = '60s';

create table content.share_pictures (
  asset_id uuid not null,
  revision integer not null,
  jpeg bytea not null check (octet_length(jpeg) between 1 and 1048576),
  primary key (asset_id, revision),
  constraint share_pictures_revision_fkey foreign key (asset_id, revision)
    references content.asset_revisions (asset_id, revision) on delete cascade
);
