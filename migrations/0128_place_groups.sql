-- #871 (D-446) A person's superclusters and clusters. Owner: geography (`geography.place_groups`, `geography.group_members`:
-- personal, authoritative, erased with the universe and on Clear).
--
-- Why. The owner agreed that a person's stars are grouped by code and named by the Cartographer's model from that person's own
-- reading. When a star forms, the Cartographer puts it in the cluster whose stars are closest to it (the catalogue's
-- `content.system_closeness`), or starts a new cluster, which joins a supercluster the same way. Grouping is set once: a star
-- never changes cluster and a cluster never changes supercluster, so the membership row and a group's level and supercluster are
-- never updated (triggers refuse it). A group's name is replaced only when the group gains a star, so the name and where it came
-- from are the only columns an update may change.
--
-- Query shapes: the read `universe-place-groups.v1` and the Cartographer's settle read one universe's groups in `formed_order`
-- and its members in `joined_order` (the unique indexes below); the settle inserts groups and members and renames groups by id.
-- Growth: at most one cluster, one supercluster and one membership per star, and a universe holds at most 1000 places, so a few
-- rows per person. Retention: for as long as the places. Erasure and Clear delete them with Geography's other tables, before the
-- places (`geography/adapters/erasure.ts`). Lock order: written only inside a Cartographer run's apply transaction, after the
-- personal root. Rollout: additive. A process from before this change neither reads nor writes these tables; a star it forms
-- is grouped by the next run of this release, like a star that formed before grouping existed.
set local lock_timeout = '5s';
set local statement_timeout = '60s';

create table geography.place_groups (
  universe_id uuid not null references identity.universes(id) on delete restrict,
  privacy_epoch integer not null check (privacy_epoch > 0),
  id uuid not null,
  -- The group's level and the system id of the star that founded it, so a run can name a group before its id exists.
  group_key text not null check (group_key ~ '^(cluster|supercluster):[a-z0-9][a-z0-9._-]{0,159}$'),
  level text not null check (level in ('cluster', 'supercluster')),
  supercluster_id uuid,
  formed_order integer not null check (formed_order > 0),
  name text not null check (length(name) between 1 and 160),
  name_source text not null check (name_source in ('model', 'first_star')),
  primary key (universe_id, id),
  unique (universe_id, privacy_epoch, group_key),
  unique (universe_id, privacy_epoch, formed_order),
  check ((level = 'cluster') = (supercluster_id is not null)),
  check (group_key like level || ':%'),
  foreign key (universe_id, supercluster_id) references geography.place_groups (universe_id, id)
);

create table geography.group_members (
  universe_id uuid not null references identity.universes(id) on delete restrict,
  privacy_epoch integer not null check (privacy_epoch > 0),
  system_id uuid not null,
  cluster_id uuid not null,
  joined_order integer not null check (joined_order > 0),
  primary key (universe_id, system_id),
  unique (universe_id, privacy_epoch, joined_order),
  foreign key (universe_id, system_id) references geography.objects (universe_id, id),
  foreign key (universe_id, cluster_id) references geography.place_groups (universe_id, id)
);
create index geography_group_members_cluster on geography.group_members (universe_id, cluster_id);

-- Set once: a membership is never rewritten, and a group keeps its key, level, supercluster and order for ever.
create function geography.guard_group_member() returns trigger language plpgsql as $$
begin raise exception 'GEOGRAPHY_GROUP_MEMBER_IMMUTABLE' using errcode = '23514'; end $$;
create trigger geography_group_member_immutable before update on geography.group_members
  for each row execute function geography.guard_group_member();

create function geography.guard_place_group() returns trigger language plpgsql as $$
begin
  if (new.universe_id, new.privacy_epoch, new.id, new.group_key, new.level, new.supercluster_id, new.formed_order)
    is distinct from (old.universe_id, old.privacy_epoch, old.id, old.group_key, old.level, old.supercluster_id, old.formed_order)
  then raise exception 'GEOGRAPHY_GROUP_IMMUTABLE' using errcode = '23514'; end if;
  return new;
end $$;
create trigger geography_place_group_immutable before update on geography.place_groups
  for each row execute function geography.guard_place_group();
