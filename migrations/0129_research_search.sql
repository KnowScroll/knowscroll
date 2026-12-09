-- #895 Page search for the gap loop (D-013, D-414): web search finds new pages, only on the research host list, and code fetches and
-- counts every one before it may be a candidate for a recipe. Two new tables. Owner: content. Authoritative, shared, nonpersonal: a
-- catalogue topic id, a host, a page address and title, counts and codes. No person is named, no snippet and no search result text is
-- held, and nothing here is evidence: no ranking, plan, evidence or place reads these tables, and nothing is in the erasure registry.
--
-- 1. `content.research_searches`: the ledger of the provider's search calls, one row for each query code sends. `day` is the UTC day
--    and `query_hash` the SHA-256 of the topic id and the exact query text, which code builds from catalogue labels and a host (the text
--    itself is not kept), so the one query is sent at most once a UTC day, whatever its outcome (the unique index): a retry is never sent. A
--    row is reserved in its own short transaction before the call and settled after it, so a crash leaves a `reserved` row that the
--    next pass turns into `unknown` (the call may have left): the same discipline as the model attempt ledger. `state`: `reserved`
--    (about to be sent), `ok` (answered, `results` organic results), `failed` (conclusively refused or answered with an error: the
--    code is in `outcome`, the HTTP status in `http_status` when one arrived), `unknown` (the request may have been served: not retried,
--    and the same query is not sent again that UTC day) and `written_off` (an operator settled an unknown one, with who and why). Every row counts against the day's cap
--    (`KS_RESEARCH_SEARCH_DAILY_CAP`), because a call that may have left may have spent a credit. `purpose` says who asked: the gap
--    loop's brief pass (`gap_loop`) or an operator (`operator`). Query shapes: the day's rows (the cap's count, and the operator's
--    list) by the day index; one query on one day (the unique index); a topic's rows by the topic index. Locking: a reservation takes
--    one advisory lock (`content.research-searches`), counts the day's rows, inserts, and commits; nothing is held across the call.
--    Growth: at most the daily cap of rows a day. Retention: 90 days, deleted by the same pass that sweeps stale reservations.
-- 2. `content.research_page_candidates`: the pages that searches found for a topic and what code made of each: `eligible` (read,
--    fit, and giving the writer at least the topic-growth policy's evidence passages) or `refused` (`verdict` is the code: a stub, a
--    list, a disambiguation, a namespace page, a page that moved to one already known, or the fetch's refusal code). Keyed by topic
--    and address, so a page is read once for a topic however many searches return it; the same page may be a candidate for two
--    topics. `found_by` is the hash of the query that returned it. `passage_count` is what `evidencePassageCount` gives the page when
--    it was read, `excerpt` its opening (what the brief role is shown) and `checked_at` when it was read. The page text is not kept:
--    a recipe's production job freezes its own copy of the page. Query shapes: a topic's eligible pages newest first (the topic
--    index); one page of one topic (the primary key). Growth: a few rows for each topic and day. Retention: kept for ever, since a
--    refused row is what stops the same page being read again.
-- Lock order: nothing here nests another lock; a reservation takes only its own advisory lock.
-- Rollout: additive. A process from before this change never reads or writes either table. Nothing moves until
-- `KS_RESEARCH_SEARCH_ENABLED=1` and a daily cap above 0 on the worker.
set local lock_timeout = '5s';
set local statement_timeout = '60s';

create table content.research_searches (
  id uuid not null,
  day date not null,
  purpose text not null,
  query_hash text not null,
  topic_id text not null,
  facet_id text,
  host text not null,
  state text not null default 'reserved',
  outcome text,
  http_status integer,
  results integer,
  written_off_by text,
  written_off_reason text,
  created_at timestamptz not null default now(),
  settled_at timestamptz,
  constraint research_searches_pkey primary key (id),
  constraint research_searches_purpose_check check (purpose in ('gap_loop', 'operator')),
  constraint research_searches_hash_check check (query_hash ~ '^[0-9a-f]{64}$'),
  constraint research_searches_topic_check check (char_length(topic_id) between 1 and 160),
  constraint research_searches_facet_check check (facet_id is null or char_length(facet_id) between 1 and 160),
  constraint research_searches_host_check check (char_length(host) between 1 and 255),
  constraint research_searches_state_check check (state in ('reserved', 'ok', 'failed', 'unknown', 'written_off')),
  constraint research_searches_outcome_check check (outcome is null or (outcome ~ '^[a-z][a-z0-9_]*$' and char_length(outcome) <= 64)),
  constraint research_searches_status_check check (http_status is null or http_status between 100 and 599),
  -- An answered search says how many results it gave; a failed, unknown or written-off one says why, in a code.
  constraint research_searches_results_check check ((state = 'ok') = (results is not null) and (results is null or results between 0 and 100)),
  constraint research_searches_outcome_state_check check ((state in ('reserved', 'ok')) = (outcome is null)),
  constraint research_searches_settled_check check ((state = 'reserved') = (settled_at is null)),
  constraint research_searches_write_off_check check (
    (state = 'written_off') = (written_off_by is not null and written_off_reason is not null)
    and (written_off_by is null or char_length(written_off_by) between 1 and 120)
    and (written_off_reason is null or char_length(written_off_reason) between 1 and 500)
  )
);

comment on table content.research_searches is
  'The ledger of web searches the gap loop and operators send to find research pages: one row for each query, reserved before the call and settled after it. Shared, nonpersonal; no result text.';

create unique index research_searches_query on content.research_searches (day, query_hash);
create index research_searches_day on content.research_searches (day, state);
create index research_searches_topic on content.research_searches (topic_id, day);

create table content.research_page_candidates (
  topic_id text not null,
  page_url text not null,
  facet_id text,
  host text not null,
  found_by text not null,
  status text not null,
  verdict text not null default 'ok',
  title text,
  passage_count integer,
  excerpt text,
  policy_version text not null,
  created_at timestamptz not null default now(),
  checked_at timestamptz not null default now(),
  constraint research_page_candidates_pkey primary key (topic_id, page_url),
  constraint research_page_candidates_topic_check check (char_length(topic_id) between 1 and 160),
  constraint research_page_candidates_facet_check check (facet_id is null or char_length(facet_id) between 1 and 160),
  constraint research_page_candidates_url_check check (page_url ~ '^https://[a-z0-9.-]+/' and char_length(page_url) <= 300),
  constraint research_page_candidates_host_check check (char_length(host) between 1 and 255),
  constraint research_page_candidates_found_by_check check (found_by ~ '^[0-9a-f]{64}$'),
  constraint research_page_candidates_status_check check (status in ('eligible', 'refused')),
  constraint research_page_candidates_verdict_check check (verdict ~ '^[a-z][a-z0-9_]*$' and char_length(verdict) <= 64),
  -- A refusal says why; an eligible page says "ok" and holds what the brief role is shown of it.
  constraint research_page_candidates_verdict_status_check check ((status = 'refused') = (verdict <> 'ok')),
  constraint research_page_candidates_title_check check (title is null or char_length(title) between 1 and 300),
  constraint research_page_candidates_count_check check (passage_count is null or passage_count >= 0),
  constraint research_page_candidates_excerpt_check check (excerpt is null or char_length(excerpt) between 1 and 400),
  constraint research_page_candidates_eligible_check
    check (status <> 'eligible' or (title is not null and passage_count is not null and excerpt is not null)),
  constraint research_page_candidates_policy_check check (char_length(policy_version) between 1 and 64)
);

comment on table content.research_page_candidates is
  'Pages that web search found for a topic and that code fetched and counted: eligible for the recipe proposal, or refused with a code. Shared, nonpersonal; no page text.';

create index research_page_candidates_topic on content.research_page_candidates (topic_id, status, created_at desc);
