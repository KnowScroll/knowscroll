-- 0130_cutroom_v2_reels: the ledger of Reels from cutroom-v2 (#911, #906, D-466, D-470, D-473).
--
-- Owner: content. Two new tables, shared and nonpersonal: no account, universe or person is named, so neither personal eraser
-- touches them (declared in `adapters/cutroom-v2/stores.ts`).
-- 1. `content.cutroom_v2_orders`: the business run "make a Reel of this twin Scroll, with these facts". One row for each twin
--    revision and kind (factual or research). It freezes the facts and the request text that were sent. `twin_asset_id` is null
--    only for a fixture: a test cut of cutroom-v2 adopted into a CI or local database with no twin.
-- 2. `content.cutroom_v2_attempts`: one request to cutroom-v2 (a take), or for a fixture one adopted test cut. `request_id` is the
--    caller's key that cutroom-v2 stores, so a request that may have been sent is looked up by it and never sent twice. States:
--    `reserved -> dispatched -> accepted | refused | unknown`, `unknown -> accepted | written_off`. What the job did is recorded
--    once beside the state: its status, the result document as it came (at most 256 KB), the engine's verdict `approved`, the cost
--    (`cost_usd`, written once, no pool), then the media that was copied, then the Reel that was published. A job that failed has
--    no result; its cost is not reported (`outcome_code = 'cost_not_reported'`).
-- Media is not a new table: the copied file is a row of `content.media_objects` and the Reel's import a row of
-- `content.reel_imports` whose `run_id` is the attempt's id and `script_name` is `cutroom-v2`, so media access needs no change.
-- Reads: the commands of the operator area `cutroom2` (follow, import, publish, status, write-off) and the read-only operator page.
-- Writes: those commands only, in short transactions; never across a call to cutroom-v2, a file copy or a probe.
-- Growth: one order for each twin and a few attempts for each; tens of rows in practice. Retention: kept with the Reel and as the
-- history of what was asked and what it cost.
-- Guards: neither table is ever deleted from; identity never changes; a state moves forward only and what is set stays set.
-- A fixture row is refused by `content.refuse_fixture_reel_in_real_database()` (0014) outside a `ks_it_*` or `knowscroll_fixture_*`
-- database. Rollout: additive; no earlier release reads either table.

set local lock_timeout = '5s';
set local statement_timeout = '60s';

create table content.cutroom_v2_orders (
  id uuid primary key,
  recipe_key text not null check (char_length(recipe_key) between 1 and 80),
  twin_asset_id uuid,
  twin_revision integer check (twin_revision >= 1),
  -- The Reel's unit: the twin's, or `cutroom-v2-research-<order id>` for a research Reel (D-465), or `test-cut-<job>` for a fixture without a twin.
  explanation_unit_id text not null check (char_length(explanation_unit_id) between 1 and 160),
  topic_id text not null check (char_length(topic_id) between 1 and 160),
  research boolean not null,
  facts_json jsonb not null check (jsonb_typeof(facts_json) = 'array' and octet_length(facts_json::text) <= 65536),
  request_text text not null check (char_length(request_text) between 1 and 4000),
  fixture boolean not null default false,
  created_at timestamptz not null default clock_timestamp(),
  check ((twin_asset_id is null) = (twin_revision is null)),
  check (twin_asset_id is not null or fixture),
  -- D-465: a research Reel is in a unit of its own, named for its order.
  check (not research or explanation_unit_id = 'cutroom-v2-research-' || id::text),
  constraint cutroom_v2_orders_twin_key unique (twin_asset_id, twin_revision, research)
);

create function content.cutroom_v2_order_guard() returns trigger language plpgsql as $$
begin
  if tg_op = 'DELETE'
     or (new.id, new.recipe_key, new.twin_asset_id, new.twin_revision, new.explanation_unit_id, new.topic_id, new.research,
         new.facts_json, new.request_text, new.fixture, new.created_at)
        is distinct from
        (old.id, old.recipe_key, old.twin_asset_id, old.twin_revision, old.explanation_unit_id, old.topic_id, old.research,
         old.facts_json, old.request_text, old.fixture, old.created_at)
  then
    raise check_violation using message = 'cutroom_v2_order_immutable';
  end if;
  return new;
end $$;
create trigger cutroom_v2_order_guard before update or delete on content.cutroom_v2_orders
  for each row execute function content.cutroom_v2_order_guard();
create trigger cutroom_v2_orders_fixture_fence before insert or update on content.cutroom_v2_orders
  for each row execute function content.refuse_fixture_reel_in_real_database();

create table content.cutroom_v2_attempts (
  id uuid primary key,
  order_id uuid not null references content.cutroom_v2_orders (id) on delete restrict,
  take integer not null check (take between 1 and 999),
  origin text not null check (origin in ('sent', 'adopted')),
  request_id text not null unique check (request_id ~ '^ks-[a-z]+-[0-9a-f]{32}$'),
  request_utf8 text not null check (octet_length(request_utf8) between 1 and 100000),
  request_sha256 text not null check (
    request_sha256 ~ '^[0-9a-f]{64}$' and request_sha256 = encode(sha256(convert_to(request_utf8, 'UTF8')), 'hex')
  ),
  state text not null default 'reserved' check (
    state in ('reserved', 'dispatched', 'accepted', 'refused', 'unknown', 'written_off')
  ),
  -- A closed code, never provider text.
  outcome_code text check (outcome_code ~ '^[a-z0-9_]{1,60}$'),
  operator_note text check (char_length(operator_note) between 1 and 300),
  job_id text check (job_id ~ '^[A-Za-z0-9][A-Za-z0-9._:-]{0,127}$'),
  reserved_at timestamptz not null default clock_timestamp(),
  dispatched_at timestamptz,
  -- What the job did, recorded once.
  job_status text check (job_status in ('done', 'failed')),
  finished_at timestamptz,
  result_json jsonb check (jsonb_typeof(result_json) = 'object' and octet_length(result_json::text) <= 1048576),
  result_sha256 text check (result_sha256 ~ '^[0-9a-f]{64}$'),
  approved boolean,
  selected_cut integer check (selected_cut >= 1),
  cost_usd numeric(10, 4) check (cost_usd >= 0),
  film_s numeric(8, 3) check (film_s >= 0),
  -- The copied file.
  media_id uuid references content.media_objects (id) on delete restrict,
  media_sha256 text check (media_sha256 ~ '^[0-9a-f]{64}$'),
  imported_at timestamptz,
  -- The published Reel and how its coverage was decided. `publish_code` is why the last try did not publish (a hold or a refusal).
  asset_id uuid,
  asset_revision integer check (asset_revision >= 1),
  published_at timestamptz,
  coverage_code text check (coverage_code ~ '^[a-z0-9_]{1,60}$'),
  publish_code text check (publish_code ~ '^[a-z0-9_]{1,60}$'),
  fixture boolean not null default false,
  unique (order_id, take),
  check (origin = 'sent' or (fixture and state = 'accepted')),
  check ((state = 'accepted') = (job_id is not null)),
  check ((state = 'reserved' or origin = 'adopted') = (dispatched_at is null)),
  check ((state = 'written_off') = (operator_note is not null)),
  check ((job_status is null) = (finished_at is null)),
  check (job_status is null or state = 'accepted'),
  check ((result_json is null) = (result_sha256 is null)),
  check (result_json is null or job_status is not null),
  check ((result_json is null) = (approved is null)),
  check ((media_id is null) = (media_sha256 is null) and (media_id is null) = (imported_at is null)),
  check (media_id is null or approved is not null),
  check ((asset_id is null) = (asset_revision is null) and (asset_id is null) = (published_at is null)),
  check (asset_id is null or media_id is not null)
);

create function content.cutroom_v2_attempt_guard() returns trigger language plpgsql as $$
begin
  if tg_op = 'DELETE' then
    raise check_violation using message = 'cutroom_v2_attempt_never_deleted';
  end if;
  -- Identity never changes; the rest moves forward only, and what is set stays set.
  if (new.id, new.order_id, new.take, new.origin, new.request_id, new.request_utf8, new.request_sha256, new.reserved_at, new.fixture)
     is distinct from
     (old.id, old.order_id, old.take, old.origin, old.request_id, old.request_utf8, old.request_sha256, old.reserved_at, old.fixture)
     or (old.dispatched_at is not null and new.dispatched_at is distinct from old.dispatched_at)
     or (old.job_id is not null and new.job_id is distinct from old.job_id)
     or (old.operator_note is not null and new.operator_note is distinct from old.operator_note)
     or (old.job_status is not null and (new.job_status, new.finished_at, new.result_json, new.result_sha256, new.approved,
         new.selected_cut, new.cost_usd, new.film_s) is distinct from
         (old.job_status, old.finished_at, old.result_json, old.result_sha256, old.approved, old.selected_cut, old.cost_usd, old.film_s))
     or (old.media_id is not null and (new.media_id, new.media_sha256, new.imported_at) is distinct from
         (old.media_id, old.media_sha256, old.imported_at))
     or (old.published_at is not null and (new.asset_id, new.asset_revision, new.published_at, new.coverage_code, new.publish_code)
         is distinct from (old.asset_id, old.asset_revision, old.published_at, old.coverage_code, old.publish_code))
     or not (
       new.state = old.state
       or (old.state = 'reserved' and new.state = 'dispatched')
       or (old.state = 'dispatched' and new.state in ('accepted', 'refused', 'unknown'))
       or (old.state = 'unknown' and new.state in ('accepted', 'written_off'))
     )
  then
    raise check_violation using message = 'cutroom_v2_attempt_immutable';
  end if;
  return new;
end $$;
create trigger cutroom_v2_attempt_guard before update or delete on content.cutroom_v2_attempts
  for each row execute function content.cutroom_v2_attempt_guard();
create trigger cutroom_v2_attempts_fixture_fence before insert or update on content.cutroom_v2_attempts
  for each row execute function content.refuse_fixture_reel_in_real_database();
