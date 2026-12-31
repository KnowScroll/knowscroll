-- #1132 Feature control: which people have Reels, the Universe, Talk, threads and rooms (D-522).
--
-- Owner: access (packages/backend/src/modules/access). Authoritative.
-- access.head: one row. `revision` counts the saved changes; every save locks this row, so saves happen one after another, and every
--   API process reads it to see whether what it keeps in memory is still right.
-- access.groups: a group of people. 'admin' is built in and is made here; every other ID is a UUID the panel made.
-- access.members: who is in which group, since when, and by which change (which says who did it).
-- access.features: one row for each feature that was ever changed. `everybody`, what the others see, the mark for the switch in the code
--   ('undecided', 'remove', 'keep'), and since when it goes to these people. A feature of the code without a row goes to nobody but
--   admins. A row whose feature the code no longer has does nothing.
-- access.feature_groups: the chosen groups that have a feature. 'admin' is never here: it has everything, by the rule in the code.
-- access.changes, access.change_items: every save, who made it, and each thing it changed with its value before and after. It only grows.
--   A person is named by account ID, never by an address.
-- Query shapes: everything at once in one statement (the API's memory, and the panel; the tables are small); the groups of one account
--   (`access_members_account`); the changes newest first by primary key; later changes of one thing (`access_change_items_thing`).
-- Growth: a handful of groups and features; one member row for each person who is in a group; one change for each save by an admin.
-- Retention and erasure: a membership goes with the account and stays on "Clear exploration" (it says what the person may use, not what
--   they explored). The history stays; deleting an account empties its account columns, and that is the only update it allows.
-- Locking: a save locks `access.head`, then the accounts it adds (FOR SHARE), then writes. Account deletion never locks `access.head`.
-- Rollout: additive. The five features of today go to everybody, so nothing changes for anybody. An older process never reads the
--   tables, and its account deletion does not name them: the references to an account then do the same work (cascade, set null). But its
--   "Clear exploration" refuses a schema with account tables it does not know (CLEAR_INVENTORY_UNVERIFIED), as after every migration
--   that adds one, and it is tried again three times at most. `ks rollback` therefore refuses an older release here: go forward.
set local lock_timeout = '5s';
set local statement_timeout = '60s';

create schema access;

create table access.head (
  only_row boolean primary key default true check (only_row),
  revision integer not null check (revision >= 0)
);

create table access.groups (
  group_id text primary key
    check (group_id = 'admin' or group_id ~ '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$'),
  name text not null check (char_length(name) between 1 and 48)
);

create table access.changes (
  revision integer primary key check (revision >= 1),
  saved_at timestamptz not null default now(),
  -- An admin's save has the account until it is deleted; a command on the server has the shell user's name.
  actor_kind text not null check (actor_kind in ('admin', 'server')),
  actor_account_id uuid references identity.accounts(id) on delete set null,
  actor_name text check (char_length(actor_name) between 1 and 64),
  puts_back integer references access.changes(revision) on delete restrict,
  check ((actor_kind = 'server') = (actor_name is not null)),
  check (actor_kind = 'admin' or actor_account_id is null)
);

create table access.members (
  group_id text not null references access.groups(group_id) on delete restrict,
  account_id uuid not null references identity.accounts(id) on delete cascade,
  added_at timestamptz not null default now(),
  added_in integer not null references access.changes(revision) on delete restrict,
  primary key (group_id, account_id)
);
create index access_members_account on access.members (account_id);

create table access.features (
  feature text primary key check (feature ~ '^[a-z][a-z0-9_]{0,39}$'),
  everybody boolean not null,
  others text not null check (others in ('coming', 'hidden')),
  mark text not null check (mark in ('undecided', 'remove', 'keep')),
  since timestamptz not null default now(),
  check (everybody or mark = 'undecided')
);

create table access.feature_groups (
  feature text not null references access.features(feature) on delete restrict,
  group_id text not null references access.groups(group_id) on delete restrict check (group_id <> 'admin'),
  primary key (feature, group_id)
);

create table access.change_items (
  revision integer not null references access.changes(revision) on delete restrict,
  item_no integer not null check (item_no >= 0),
  thing text not null check (
    thing in ('feature_group', 'feature_everybody', 'feature_others', 'feature_mark', 'group', 'member')
  ),
  feature text,
  -- No reference: the group may be deleted later, and its name at the time of the change stays readable.
  group_id text,
  group_name text,
  account_id uuid references identity.accounts(id) on delete set null,
  -- 'on' and 'off', a word, a group's name, or null where there was no group or is none any more.
  before text,
  after text,
  primary key (revision, item_no),
  check (before is distinct from after),
  check ((feature is not null) = (thing like 'feature%')),
  check ((group_id is not null) = (thing in ('feature_group', 'group', 'member'))),
  check ((group_name is not null) = (thing in ('feature_group', 'member'))),
  check (thing = 'member' or account_id is null)
);
create index access_change_items_thing on access.change_items (thing, feature, group_id, account_id, revision);

-- The argument is the account column: emptying it, and nothing else, is what account deletion does.
create function access.history_only_grows() returns trigger language plpgsql as $$
begin
  if tg_op = 'UPDATE' and to_jsonb(new) -> tg_argv[0] = 'null'::jsonb
    and to_jsonb(new) - tg_argv[0] = to_jsonb(old) - tg_argv[0] then
    return new;
  end if;
  raise exception using message = 'ACCESS_HISTORY_ONLY_GROWS', errcode = '23514';
end;
$$;

create trigger history_only_grows before update or delete on access.changes
  for each row execute function access.history_only_grows('actor_account_id');
create trigger history_only_grows before update or delete on access.change_items
  for each row execute function access.history_only_grows('account_id');

insert into access.head (revision) values (0);
insert into access.groups (group_id, name) values ('admin', 'admin');
insert into access.features (feature, everybody, others, mark)
select feature, true, 'coming', 'undecided' from unnest(array['reels', 'universe', 'talk', 'threads', 'rooms']) as feature;

comment on table access.head is 'One row: how many changes to feature control were saved (D-522).';
comment on table access.groups is 'Groups of people for feature control (D-522). ''admin'' is built in.';
comment on table access.members is 'Who is in which group (D-522). Goes with the account; stays on Clear exploration.';
comment on table access.features is 'Who each feature goes to and what the others see (D-522). A feature without a row goes to nobody but admins.';
comment on table access.feature_groups is 'The chosen groups that have a feature (D-522).';
comment on table access.changes is 'Every saved change of feature control: when and by whom (D-522). It only grows.';
comment on table access.change_items is 'What each saved change of feature control changed, before and after (D-522). It only grows.';
