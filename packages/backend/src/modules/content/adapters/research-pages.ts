import { sql, type Kysely, type Transaction } from 'kysely';
import type { Database } from '../../../infrastructure/postgres/database.js';
import { canonicalPageUrl, type PageCandidate } from '../domain/library/page-search.js';

type Queryable = Kysely<Database> | Transaction<Database>;

/**
 * The pages that web search found for a planet and code fetched and counted (#895, migration 0129, `content.research_page_candidates`).
 * Shared, nonpersonal: an address, a host, a title, a count and an opening; no page text and no search snippet. Every function is one short
 * statement. A page is keyed by planet and address, so it is read once for a planet however many searches return it.
 */

/** One page as the step stores it. */
export interface FoundPageRow {
  readonly topicId: string;
  readonly pageUrl: string;
  readonly facetId?: string;
  readonly host: string;
  /** The hash of the query whose results listed it. */
  readonly foundBy: string;
  readonly policyVersion: string;
  readonly checkedAt: Date;
  readonly verdict:
    | { readonly status: 'eligible'; readonly title: string; readonly passages: number; readonly excerpt: string }
    | { readonly status: 'refused'; readonly code: string; readonly title?: string; readonly passages?: number };
}

/** Stores what became of a page, first seen when it was read. A page already stored for the planet is left as it is: `false`. */
export async function recordFoundPage(db: Queryable, row: FoundPageRow): Promise<boolean> {
  const { verdict } = row;
  const { rows } = await sql<{ page_url: string }>`insert into content.research_page_candidates
    (topic_id, page_url, facet_id, host, found_by, status, verdict, title, passage_count, excerpt, policy_version, created_at, checked_at)
    values (${row.topicId}, ${row.pageUrl}, ${row.facetId ?? null}, ${row.host}, ${row.foundBy},
      ${verdict.status}, ${verdict.status === 'eligible' ? 'ok' : verdict.code},
      ${verdict.title ?? null}, ${verdict.passages ?? null}, ${verdict.status === 'eligible' ? verdict.excerpt : null},
      ${row.policyVersion}, ${row.checkedAt}, ${row.checkedAt})
    on conflict (topic_id, page_url) do nothing returning page_url`.execute(db);
  return rows.length === 1;
}

/** Every address stored for a planet, of any status, in canonical form: a page that was read is not read again. */
export async function readFoundAddresses(db: Queryable, topicId: string): Promise<ReadonlySet<string>> {
  const { rows } = await sql<{ page_url: string }>`select page_url from content.research_page_candidates
    where topic_id = ${topicId}`.execute(db);
  return new Set(rows.map((row) => canonicalPageUrl(row.page_url) ?? row.page_url));
}

/** The planet's eligible found pages, newest first: what the brief role may be shown beside the pages its jobs froze. Bounded, so a planet with many stays cheap. */
export async function readEligibleFoundPages(
  db: Queryable,
  topicId: string,
  limit = 32,
): Promise<readonly PageCandidate[]> {
  const { rows } = await sql<{
    page_url: string;
    title: string;
    passage_count: number;
    excerpt: string;
  }>`select page_url, title,
      passage_count, excerpt from content.research_page_candidates
    where topic_id = ${topicId} and status = 'eligible'
    order by created_at desc, page_url limit ${limit}`.execute(db);
  return rows.map((row) => ({
    url: row.page_url,
    title: row.title,
    passages: row.passage_count,
    excerpt: row.excerpt,
  }));
}
