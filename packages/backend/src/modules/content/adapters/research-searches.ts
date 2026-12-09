import { sql, type Kysely, type Transaction } from 'kysely';
import type { Database } from '../../../infrastructure/postgres/database.js';
import { withTransaction } from '../../../infrastructure/postgres/personal-scope.js';

type Queryable = Kysely<Database> | Transaction<Database>;

/**
 * The ledger of web searches (#895, migration 0129, `content.research_searches`): one row for each query code sends to the search provider.
 * Shared, nonpersonal: a catalogue topic id, a host, a hash of the query, counts and codes; no query text, no snippet and no result. A search
 * is **reserved in its own short transaction before the call and settled after it**, so nothing holds a lock across the network and a crash
 * leaves a row that says what may have happened. One query is sent at most once a UTC day, whatever came of it (a unique index): a search
 * is never retried, and the same query is not sent again that UTC day, whatever came of it (an unknown outcome included).
 */

export const SEARCH_STATES = ['reserved', 'ok', 'failed', 'unknown', 'written_off'] as const;
export type SearchState = (typeof SEARCH_STATES)[number];

/** Who asked for a search: the gap loop's brief pass, or an operator. */
export type SearchPurpose = 'gap_loop' | 'operator';

export interface SearchReservation {
  readonly id: string;
  /** The UTC day, `YYYY-MM-DD`. */
  readonly day: string;
  readonly purpose: SearchPurpose;
  /** The SHA-256 of the topic id and the query text. */
  readonly queryHash: string;
  readonly topicId: string;
  readonly facetId?: string;
  readonly host: string;
}

/** What a reservation came to. `cap_reached`: the day already holds as many searches as the cap. `already_searched`: this query went out today. */
export type ReserveOutcome = 'reserved' | 'cap_reached' | 'already_searched';

/**
 * Reserves one search for the day, in its own short transaction that holds one advisory lock (so two reservations never both see room for
 * the last search of the cap). Every row of the day counts against the cap, whatever its state: a call that may have left may have spent a
 * credit. A cap of 0 reserves nothing. Never called inside another transaction.
 */
export function reserveSearch(
  db: Kysely<Database>,
  reservation: SearchReservation,
  dailyCap: number,
): Promise<ReserveOutcome> {
  return withTransaction(db, 'content.research-search-reserve', async (trx) => {
    await sql`select pg_advisory_xact_lock(hashtextextended('content.research-searches', 0))`.execute(trx);
    const same = await sql<{ id: string }>`select id from content.research_searches
      where day = ${reservation.day}::date and query_hash = ${reservation.queryHash}`.execute(trx);
    if (same.rows.length > 0) return 'already_searched';
    const { rows } = await sql<{ n: string }>`select count(*) as n from content.research_searches
      where day = ${reservation.day}::date`.execute(trx);
    if (Number(rows[0]?.n ?? 0) >= dailyCap) return 'cap_reached';
    await sql`insert into content.research_searches (id, day, purpose, query_hash, topic_id, facet_id, host)
      values (${reservation.id}::uuid, ${reservation.day}::date, ${reservation.purpose}, ${reservation.queryHash},
        ${reservation.topicId}, ${reservation.facetId ?? null}, ${reservation.host})`.execute(trx);
    return 'reserved';
  });
}

/** What a settled search records: an answer with its result count, or a code (and the HTTP status when one arrived). */
export type Settlement =
  | { readonly state: 'ok'; readonly results: number }
  | { readonly state: 'failed' | 'unknown'; readonly outcome: string; readonly status?: number };

/** Settles a reserved search. A row that is no longer `reserved` (an earlier pass swept it, an operator wrote it off) is left as it is: `false`. */
export async function settleSearch(db: Queryable, id: string, settlement: Settlement): Promise<boolean> {
  const { rows } = await sql<{ id: string }>`update content.research_searches
    set state = ${settlement.state},
      outcome = ${settlement.state === 'ok' ? null : settlement.outcome},
      http_status = ${settlement.state === 'ok' ? null : (settlement.status ?? null)},
      results = ${settlement.state === 'ok' ? settlement.results : null},
      settled_at = now()
    where id = ${id}::uuid and state = 'reserved' returning id`.execute(db);
  return rows.length === 1;
}

/** The bounds of the sweep: how long a reservation may stand before it is read as unknown, and how long a row is kept. */
export const SWEEP = Object.freeze({ staleReservationMinutes: 30, retentionDays: 90 });

/**
 * Turns reservations that stand too long into `unknown` (the worker stopped between the reservation and the answer: the call may have
 * left, so it is not retried) and deletes rows past their retention. "Too long" is measured on the database's own clock, the one that
 * stamped the reservation, so a worker's clock never decides it; retention is counted in UTC days from `now`. Both are one statement each.
 * Counts only.
 */
export async function sweepSearches(
  db: Queryable,
  now: Date,
): Promise<{ readonly abandoned: number; readonly purged: number }> {
  const abandoned = await sql<{ id: string }>`update content.research_searches
    set state = 'unknown', outcome = 'abandoned', settled_at = now()
    where state = 'reserved' and created_at < now() - make_interval(mins => ${SWEEP.staleReservationMinutes})
    returning id`.execute(db);
  const cutoff = new Date(now.getTime() - SWEEP.retentionDays * 86_400_000).toISOString().slice(0, 10);
  const purged = await sql<{ id: string }>`delete from content.research_searches
    where day < ${cutoff}::date returning id`.execute(db);
  return { abandoned: abandoned.rows.length, purged: purged.rows.length };
}

/** How many searches the ledger holds for a UTC day, of every state: what the cap counts. */
export async function countSearchesOn(db: Queryable, day: string): Promise<number> {
  const { rows } = await sql<{ n: string }>`select count(*) as n from content.research_searches
    where day = ${day}::date`.execute(db);
  return Number(rows[0]?.n ?? 0);
}

/** Whether the gap loop already searched for a planet on a UTC day: it looks for pages for a planet once a day. */
export async function searchedForTopicOn(
  db: Queryable,
  topicId: string,
  day: string,
  purpose: SearchPurpose,
): Promise<boolean> {
  const { rows } = await sql<{ id: string }>`select id from content.research_searches
    where topic_id = ${topicId} and day = ${day}::date and purpose = ${purpose} limit 1`.execute(db);
  return rows.length > 0;
}

/**
 * Whether a planet was looked for by `purpose` in the last `days` UTC days (counting the day `days` before `day`) and that look gave
 * nothing: no page of the planet was stored since. Only an answered search (`ok`) is a look: one that failed, whose outcome is unknown or
 * that was written off tells nothing about what the provider holds, so it never keeps a planet waiting. Search results change slowly, so asking
 * the same queries again of a planet that gave nothing new only spends the cap.
 */
export async function lastSearchGaveNothing(
  db: Queryable,
  topicId: string,
  day: string,
  purpose: SearchPurpose,
  days: number,
): Promise<boolean> {
  const { rows } = await sql<{ quiet: boolean }>`with last as (
      select max(day) as day from content.research_searches
      where topic_id = ${topicId} and purpose = ${purpose} and state = 'ok' and day < ${day}::date)
    select coalesce(
      last.day >= ${day}::date - ${days}::int and not exists (
        select 1 from content.research_page_candidates c
        where c.topic_id = ${topicId} and c.created_at >= (last.day::timestamp at time zone 'UTC')),
      false) as quiet from last`.execute(db);
  return rows[0]?.quiet === true;
}

/** One row of the operator's list. No query text, no snippet, no result. */
export interface SearchListing {
  readonly id: string;
  readonly day: string;
  readonly purpose: SearchPurpose;
  readonly topicId: string;
  readonly facetId: string | null;
  readonly host: string;
  readonly state: SearchState;
  readonly outcome: string | null;
  readonly httpStatus: number | null;
  readonly results: number | null;
  readonly createdAt: string;
  readonly settledAt: string | null;
}

/** The rows of the ledger newest first, optionally of one state or one UTC day, and the day's count by state. */
export async function listSearches(
  db: Queryable,
  options: { readonly state?: SearchState; readonly day?: string; readonly limit?: number },
): Promise<{
  readonly counts: Readonly<Partial<Record<SearchState, number>>>;
  readonly searches: readonly SearchListing[];
}> {
  const day = options.day ?? null;
  const { rows } = await sql<{
    id: string;
    day: string;
    purpose: SearchPurpose;
    topic_id: string;
    facet_id: string | null;
    host: string;
    state: SearchState;
    outcome: string | null;
    http_status: number | null;
    results: number | null;
    created_at: Date;
    settled_at: Date | null;
  }>`select id, to_char(day, 'YYYY-MM-DD') as day, purpose, topic_id, facet_id, host, state, outcome, http_status, results, created_at, settled_at
    from content.research_searches
    where (${day}::date is null or day = ${day}::date) and (${options.state ?? null}::text is null or state = ${options.state ?? null})
    order by created_at desc, id limit ${options.limit ?? 100}`.execute(db);
  const counted = await sql<{
    state: SearchState;
    n: string;
  }>`select state, count(*) as n from content.research_searches
    where (${day}::date is null or day = ${day}::date) group by state`.execute(db);
  const counts: Partial<Record<SearchState, number>> = {};
  for (const row of counted.rows) counts[row.state] = Number(row.n);
  return {
    counts,
    searches: rows.map((row) => ({
      id: row.id,
      day: row.day,
      purpose: row.purpose,
      topicId: row.topic_id,
      facetId: row.facet_id,
      host: row.host,
      state: row.state,
      outcome: row.outcome,
      httpStatus: row.http_status,
      results: row.results,
      createdAt: row.created_at.toISOString(),
      settledAt: row.settled_at === null ? null : row.settled_at.toISOString(),
    })),
  };
}

/**
 * An operator's settlement of a search whose outcome is unknown: it moves to `written_off` with who and why. It sends nothing
 * (the query's one row for that UTC day stays, so it is not sent again that day) and does not prove the provider did nothing; it records that a person looked.
 */
export async function writeOffSearch(
  db: Queryable,
  id: string,
  by: string,
  reason: string,
): Promise<'written_off' | 'not_found' | 'not_unknown'> {
  const updated = await sql<{ id: string }>`update content.research_searches
    set state = 'written_off', written_off_by = ${by}, written_off_reason = ${reason}, settled_at = coalesce(settled_at, now())
    where id = ${id}::uuid and state = 'unknown' returning id`.execute(db);
  if (updated.rows.length === 1) return 'written_off';
  const found = await sql<{ id: string }>`select id from content.research_searches where id = ${id}::uuid`.execute(db);
  return found.rows.length === 1 ? 'not_unknown' : 'not_found';
}
