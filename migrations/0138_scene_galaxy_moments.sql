-- #982 (D-493) The mark of "the moment" a subject becomes a galaxy. Owner: scenes (`scenes.galaxy_moments`: personal,
-- authoritative, erased with the universe and on Clear).
--
-- Why. When a subject becomes a galaxy for a person (a row in `geography.galaxies`, D-492), the app plays a one-time animation, "the
-- moment". The owner's rule (#928, G4 A): it waits for the person, with no time limit, and plays once, on whichever device opens the
-- Universe first. A second device must see that it was already shown and draw the galaxy as already formed. This table is that
-- mark. It is modelled on `scenes.formation_presentations` (0038, a birth's claim then finish), with two differences: there is no
-- freshness window, so nothing lapses and a moment waits for ever until it is claimed and finished; and the row is created on the
-- first claim, not when the galaxy forms, so Geography's apply step is untouched and a galaxy nobody has opened yet has no row.
--
-- One row per person per galaxy (`universe_id`, `system_id`, the galaxy's system on the map). A row holds the claim (`claim_id`, the
-- `device_token` of the claimant the client chose, `claimed_at`, and `claim_expires_at` 30 seconds later, as for a birth) and, once
-- the claimant finishes, `disposition` ('shown' or 'skipped') with `finished_at`. A claim that has expired can be taken over by any
-- claimant, which replaces the claim columns; a finished row never changes again. The foreign key means a row can only exist for a
-- galaxy the person really has; code checks that through Geography's public read before it writes.
--
-- Query shapes: the read lists a universe's rows to tell which galaxies still await their moment (the primary key); a claim finds
-- one row by (`universe_id`, `system_id`); a finish finds it the same way and checks `claim_id`. Growth: at most one row per galaxy,
-- and a universe holds at most 1000 places, so a few rows per person. Retention: for as long as the galaxies. Erasure and Clear
-- delete the rows with Scenes' other tables (`scenes/adapters/erasure.ts`), which Scenes erases before Geography so the foreign key
-- to `geography.galaxies` never blocks Geography's own erasure. Lock order: written only under the personal root, after it.
-- Rollout: additive. A process from before this change neither reads nor writes the table; while a row exists the foreign key
-- blocks an older process's erasure or Clear of the galaxies: it fails closed and the job retries until this release's erasure runs.
set local lock_timeout = '5s';
set local statement_timeout = '60s';

create table scenes.galaxy_moments (
  universe_id uuid not null references identity.universes(id) on delete restrict,
  privacy_epoch integer not null check (privacy_epoch > 0),
  system_id uuid not null,
  claim_id uuid not null,
  device_token uuid not null,
  claimed_at timestamptz not null,
  claim_expires_at timestamptz not null check (claim_expires_at = claimed_at + interval '30 seconds'),
  disposition text check (disposition in ('shown', 'skipped')),
  finished_at timestamptz,
  primary key (universe_id, system_id),
  foreign key (universe_id, system_id) references geography.galaxies (universe_id, system_id) on delete restrict,
  check ((disposition is null) = (finished_at is null)),
  check (finished_at is null or finished_at >= claimed_at)
);
create unique index galaxy_moments_claim on scenes.galaxy_moments (claim_id);

comment on table scenes.galaxy_moments is
  'Whether the moment a subject became a galaxy has been shown to a person: one row per galaxy, created on the first claim, claimed by one device at a time, finished once as shown or skipped. Never lapses.';

-- Which device holds the claim and when it ends are the only things that change before the end, and only an expired claim may be
-- replaced. A finished row never changes.
create function scenes.guard_galaxy_moment() returns trigger language plpgsql as $$
begin
  if (new.universe_id, new.privacy_epoch, new.system_id) is distinct from (old.universe_id, old.privacy_epoch, old.system_id)
     or old.disposition is not null
  then raise exception 'GALAXY_MOMENT_IMMUTABLE' using errcode = '23514'; end if;
  if new.claim_id is distinct from old.claim_id then
    -- A takeover: only once the old claim has run out, and it finishes nothing.
    if new.claimed_at < old.claim_expires_at or new.disposition is not null
    then raise exception 'GALAXY_MOMENT_CLAIM_HELD' using errcode = '23514'; end if;
  elsif (new.device_token, new.claimed_at, new.claim_expires_at) is distinct from (old.device_token, old.claimed_at, old.claim_expires_at)
  then raise exception 'GALAXY_MOMENT_IMMUTABLE' using errcode = '23514'; end if;
  return new;
end $$;
create trigger scenes_galaxy_moment_guard before update on scenes.galaxy_moments
  for each row execute function scenes.guard_galaxy_moment();
