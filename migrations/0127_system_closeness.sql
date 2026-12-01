-- #871 How close two stars' subjects are, as a score set once per pair of stars in the catalogue and the same for everyone.
--
-- Owner: content. Authoritative. Shared content, not personal data: nothing here has a universe_id or an account column, and
-- nothing is in the erasure registry. A row names two catalogue systems and a number; no person, no words of a person, no
-- count of readers.
-- `content.system_closeness`: one row per pair of systems (`system_a` sorts before `system_b`, so a pair has one row whichever
-- way it is asked for). `score` is 0 to 1 with three decimals: 0 is two stars with nothing in common, 1 is one subject. A person's
-- stars are grouped by these scores, so they are authored (`domain/library/closeness.ts`), reviewed in the pull request that adds a
-- star, and never computed from what readers do. `introduced_in` is the release that brought the pair: the catalogue of release N
-- holds the pairs introduced up to N, so what a Geography run pinned reads the same for ever. The scores are outside the release's
-- digest, which stays what every earlier coverage mapping recorded.
-- A pair is set once: an UPDATE or DELETE is refused, and a pair is inserted only by a release after the one the pointer names (the
-- same rule as a node), except the seed below. A star added later brings its scores to every other star in the release that adds it.
-- Query shapes: every pair introduced up to a release (a sequential read of a table of n(n-1)/2 rows, kept by the process with the
-- release it belongs to). Indexes: the primary key; `introduced_in` for the release read. Growth: a hundred stars are under five thousand
-- rows. Retention: none. Correction/erasure: none; a score is not personal and is never rewritten.
-- Rollout: additive. An older process never reads this table. The seed is the fifteen pairs of the six stars of release 1.
set local lock_timeout = '5s';
set local statement_timeout = '60s';

create table content.system_closeness (
  system_a text not null,
  system_b text not null,
  score numeric(4, 3) not null,
  introduced_in integer not null,
  created_at timestamptz not null default now(),
  constraint system_closeness_pkey primary key (system_a, system_b),
  constraint system_closeness_order_check check (system_a < system_b),
  constraint system_closeness_score_check check (score >= 0 and score <= 1),
  constraint system_closeness_a_fkey foreign key (system_a) references content.concept_nodes (node_id),
  constraint system_closeness_b_fkey foreign key (system_b) references content.concept_nodes (node_id),
  constraint system_closeness_introduced_fkey foreign key (introduced_in) references content.concept_releases (release_id)
);

comment on table content.system_closeness is
  'How close two catalogue systems are, 0 to 1, set once per pair and the same for everyone. Append-only. Shared, nonpersonal.';

create index system_closeness_introduced on content.system_closeness (introduced_in);

insert into content.system_closeness (system_a, system_b, score, introduced_in) values
  ('computing', 'earth', 0.100, 1),
  ('computing', 'history', 0.150, 1),
  ('computing', 'human-body', 0.100, 1),
  ('computing', 'machine-learning', 0.900, 1),
  ('computing', 'space', 0.250, 1),
  ('earth', 'history', 0.200, 1),
  ('earth', 'human-body', 0.450, 1),
  ('earth', 'machine-learning', 0.100, 1),
  ('earth', 'space', 0.600, 1),
  ('history', 'human-body', 0.200, 1),
  ('history', 'machine-learning', 0.050, 1),
  ('history', 'space', 0.200, 1),
  ('human-body', 'machine-learning', 0.250, 1),
  ('human-body', 'space', 0.300, 1),
  ('machine-learning', 'space', 0.150, 1);

-- A pair is set once. The trigger functions are the catalogue's own (0117): the same refusal for a changed or deleted row, and for
-- a pair inserted at or below the release the pointer names. The seed above is inserted before these triggers exist.
create trigger system_closeness_immutable before update or delete on content.system_closeness
for each row execute function content.concept_immutable();
create trigger system_closeness_introduced_after_pointer before insert on content.system_closeness
for each row execute function content.concept_introduced_after_pointer();

-- The pair must be of two systems, which a foreign key to the node table alone does not say.
create function content.system_closeness_of_systems() returns trigger language plpgsql as $$
begin
  if (select count(*) from content.concept_nodes where node_id in (new.system_a, new.system_b) and kind = 'system') <> 2 then
    raise exception using message = 'CONTENT_CLOSENESS_NOT_SYSTEMS', errcode = '23514';
  end if;
  return new;
end;
$$;

create trigger system_closeness_of_systems before insert on content.system_closeness
for each row execute function content.system_closeness_of_systems();
