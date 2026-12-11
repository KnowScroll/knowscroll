-- #975 (D-492) A person's galaxies. Owner: geography (`geography.galaxies`: personal, authoritative, erased with the universe and on
-- Clear). The same migration adds `galaxy_planets` to the catalogue's revision table (owner: content, shared, nonpersonal).
--
-- Why. The owner agreed that a subject becomes a galaxy for one person once that person has formed enough of its planets, and that the
-- number is worked out by a rule with a floor of three, which the catalogue's policy for a subject may override (#928, comment
-- 7610268933). When the person's planets under a subject reach that number, the Cartographer's apply step, in the same transaction
-- that forms a planet or applies any other delta that changes structure, writes one row here for that person and subject. The row is written once and never
-- undone: a later change of the number, a retired topic or a person who stops reading does not touch it, and no code path deletes it
-- but erasure. A friend's visit never shows it (the visit contract is unchanged). Nothing else is written: no place row, id, group or
-- payload is touched, so the stored map is the same with or without the galaxy.
--
-- `galaxy_planets` on a revision of a catalogue system is the override of that number. Null (the default) means "work it out by the
-- rule" (the servable topics less one, from 3 to 6, and never for a subject with fewer than 4 servable topics); 0 means never; 1 to
-- 12 is that fixed number, which skips the four-topic minimum. Only code works the number out, from the catalogue release a run
-- pinned, so it is deterministic. It is outside the release digest, like the thresholds beside it. A trigger refuses it on a topic or a
-- facet.
--
-- Query shapes: the read `universe-place-groups.v1` and the apply step read one universe's galaxies in formed order (the index
-- below); the apply step inserts galaxies. Growth: at most one row per system, and a universe holds at most 1000 places, so a few rows
-- per person. Retention: for as long as the places. Erasure and Clear delete them with Geography's other tables, before the places
-- they name (`geography/adapters/erasure.ts`); the personal data export lists the subject's name and when it formed. Lock order:
-- written only inside a Cartographer run's apply transaction, after the personal root, and only by a delta that changes structure
-- (its `structure_revision` moves): a delta that only sets activity never writes one, because inactivity changes activity only.
-- Rollout: additive. A process from before this change neither reads nor writes the table or the column; a person who qualified under
-- it is promoted by their next structural delta under this release. While a galaxy row exists, the foreign key to `geography.objects`
-- blocks an older process's erasure or Clear of the places: it fails closed and the job retries (as 0128 did) until this release's
-- erasure, which deletes galaxies first, runs. The read that carries galaxies is `universe-place-groups.v2`; a read that names no
-- version still answers v1, without them.
set local lock_timeout = '5s';
set local statement_timeout = '60s';

alter table content.concept_node_revisions add column galaxy_planets integer;
alter table content.concept_node_revisions add constraint concept_node_revisions_galaxy_planets_check
  check (galaxy_planets is null or galaxy_planets between 0 and 12) not valid;
-- The column is new and every row holds null, and the table is the catalogue's few hundred revisions, so validating takes no noticeable lock.
-- squawk-ignore constraint-missing-not-valid
alter table content.concept_node_revisions validate constraint concept_node_revisions_galaxy_planets_check;
comment on column content.concept_node_revisions.galaxy_planets is
  'A system''s override of how many of its planets a person must form for the subject to become their galaxy: null = by the rule, 0 = never, 1 to 12 = that number. Systems only.';

-- Only a system carries it.
create function content.concept_galaxy_planets_on_system() returns trigger language plpgsql as $$
begin
  if new.galaxy_planets is not null
     and (select kind from content.concept_nodes where node_id = new.node_id) is distinct from 'system' then
    raise exception using message = 'CONTENT_GALAXY_PLANETS_NOT_A_SYSTEM', errcode = '23514';
  end if;
  return new;
end;
$$;
create trigger concept_node_revisions_galaxy_planets before insert on content.concept_node_revisions
for each row execute function content.concept_galaxy_planets_on_system();

create table geography.galaxies (
  universe_id uuid not null references identity.universes(id) on delete restrict,
  privacy_epoch integer not null check (privacy_epoch > 0),
  -- The subject: the person's system place (its id never changes).
  system_id uuid not null,
  formed_at timestamptz not null,
  -- The Geography revision of the delta whose apply wrote it.
  revision integer not null check (revision > 0),
  -- The rule that worked the number out; a later rule writes a later version and never rewrites a row.
  rule_version text not null check (rule_version ~ '^galaxy-rule\.v[0-9]{1,3}$'),
  -- The number in force when it was written, and the person's planets under the subject at that moment: never fewer.
  planets_required integer not null check (planets_required between 1 and 12),
  planets_at_formation integer not null check (planets_at_formation between 1 and 1000),
  primary key (universe_id, system_id),
  check (planets_at_formation >= planets_required),
  foreign key (universe_id, system_id) references geography.objects (universe_id, id)
);
create index geography_galaxies_formed on geography.galaxies (universe_id, privacy_epoch, formed_at, system_id);

comment on table geography.galaxies is
  'A subject that became a galaxy for one person. Written once by the Cartographer''s apply step, never updated, deleted only by erasure and Clear.';

-- Set once: no column of a galaxy is ever rewritten.
create function geography.guard_galaxy() returns trigger language plpgsql as $$
begin raise exception 'GEOGRAPHY_GALAXY_IMMUTABLE' using errcode = '23514'; end $$;
create trigger geography_galaxy_immutable before update on geography.galaxies
  for each row execute function geography.guard_galaxy();
