import { createHash, randomUUID } from 'node:crypto';
import type { Kysely } from 'kysely';
import type { Database } from '../../../infrastructure/postgres/database.js';
import { ResearchRefusal, researchUrl, type ResearchPage } from '../../../infrastructure/research/public-pages.js';
import type { SearchOutcome, WebSearch } from '../../../infrastructure/research/serper.js';
import { readCatalogueIn } from '../adapters/catalogue-store.js';
import { readCandidatePages } from '../adapters/recipe-proposals.js';
import {
  readEligibleFoundPages,
  readFoundAddresses,
  recordFoundPage,
  type FoundPageRow,
} from '../adapters/research-pages.js';
import {
  reserveSearch,
  lastSearchGaveNothing,
  searchedForTopicOn,
  settleSearch,
  sweepSearches,
  countSearchesOn,
  type SearchPurpose,
} from '../adapters/research-searches.js';
import { recipeBookOf } from '../adapters/stored-recipes.js';
import { readTopicOriginPages } from '../adapters/topic-candidates.js';
import { cleanTitle, candidateVerdict, seedLinkVerdict } from '../domain/catalogue/topic-growth.js';
import {
  PAGE_SEARCH_POLICY,
  RESULT_DROPS,
  canonicalPageUrl,
  pagesToRead,
  planQueries,
  searchHostsOf,
  type PlannedQuery,
  type ResultDrop,
} from '../domain/library/page-search.js';
import { evidencePassageCount } from './evidence.js';
import { excerptOf, utcDayOf } from './recipe-brief.js';

/** What a find-pages step needs besides the database: the provider's search, the page fetch, and the day's cap. */
export interface FindPagesDependencies {
  readonly db: Kysely<Database>;
  /** The provider's search, or `undefined` where search is off: the step then plans and reports, and sends nothing. Must run outside a transaction. */
  readonly search: WebSearch | undefined;
  /** `fetchResearchPage`, or a fixture's: the one fetch every research page goes through, which refuses a host off the list again. Must run outside a transaction. */
  readonly read: (url: string) => Promise<ResearchPage>;
  /** `KS_RESEARCH_SEARCH_DAILY_CAP`: searches per UTC day, of every purpose. 0 means none. */
  readonly dailyCap: number;
  readonly now?: () => Date;
}

export interface FindPagesRequest {
  readonly topicId: string;
  /** The facet a gap is about, when it is about one. */
  readonly facetId?: string;
  readonly purpose: SearchPurpose;
  /**
   * The gap loop's mode: do nothing while the planet already has an eligible page no recipe uses, look for one planet at most once a UTC
   * day, and not again for {@link PAGE_SEARCH_POLICY.quietDays} days after an answered look that stored no page. An operator's request is held to none of them.
   */
  readonly onlyIfNeeded?: boolean;
  /** Plan only: read the library, build the queries, print them. No search, no fetch, no row. */
  readonly dryRun?: boolean;
}

/** Why a run ended before it had asked everything. */
export type FindPagesStop = 'cap_reached' | 'search_failed' | 'search_unknown' | 'deadline' | 'aborted';

export type FindPagesResult =
  /** Nothing was done: the planet or facet is not in the catalogue, or no query could be built. */
  | { readonly kind: 'refused'; readonly reason: 'topic_unknown' | 'facet_unknown' | 'no_query' }
  /** Search is off in this process (the switch, the cap or the key): nothing was sent, nothing was written. */
  | { readonly kind: 'disabled' }
  /** What a run would ask, and what it knows: nothing was sent or written. */
  | {
      readonly kind: 'dry_run';
      /** Whether a real run could send anything now. */
      readonly enabled: boolean;
      readonly hosts: readonly string[];
      readonly queries: readonly PlannedQuery[];
      readonly knownPages: number;
      readonly freshPages: number;
      readonly searchesToday: number;
      readonly dailyCap: number;
    }
  /** The gap loop's mode found nothing to do. */
  | {
      readonly kind: 'not_needed';
      readonly reason: 'fresh_pages_waiting' | 'searched_today' | 'nothing_new_lately';
      readonly freshPages: number;
    }
  | {
      readonly kind: 'done';
      /** Searches sent. */
      readonly searched: number;
      /** Queries not sent because the same query already went out today. */
      readonly skipped: number;
      /** Searches that came back as a refusal or an error, and searches whose outcome is unknown (not retried: the query is not sent again that UTC day). */
      readonly failed: number;
      readonly unknown: number;
      /** Organic results the searches gave, and what code dropped of them, by reason. */
      readonly results: number;
      readonly dropped: Readonly<Record<ResultDrop, number>>;
      /** Pages fetched and counted, and what became of them. */
      readonly fetched: number;
      readonly eligible: number;
      readonly refused: number;
      /** Pages whose fetch failed in a way that may pass (the network's): not stored, read again by a later search. */
      readonly deferred: number;
      readonly stopped?: FindPagesStop;
    };

export type FindPages = (request: FindPagesRequest, signal: AbortSignal) => Promise<FindPagesResult>;

/** The refusals of a fetch that may pass: the network's, not the page's. */
const TRANSIENT = new Set(['dns_timeout', 'request_timeout', 'network_failed']);

/**
 * Whether a fetch failed in a way that may pass: the network's (a timeout, a reset), a host that answered busy (HTTP 408, 425, 429 or any 5xx),
 * or anything that is not a refusal of the research reader at all. Such a page is not stored, so a later run reads it again; a page that is gone
 * (404, 410) or that the host refuses (any other status) is stored as refused, so it stops taking one of the run's few fetches.
 */
function transientFailure(error: unknown): boolean {
  if (!(error instanceof ResearchRefusal)) return true;
  if (TRANSIENT.has(error.code)) return true;
  if (error.code !== 'http_refused') return false;
  const status = error.status;
  return status === undefined || status === 408 || status === 425 || status === 429 || status >= 500;
}

const sha256Hex = (text: string): string => createHash('sha256').update(text).digest('hex');

/** The identity of one query on one planet: what the ledger's one-a-day rule and the candidate's `found_by` are made of. */
const queryHashOf = (topicId: string, query: string): string => sha256Hex(`${topicId}\u0000${query}`);

/** The research URL rule as a transform: the address in the form it would be fetched, or `undefined` for anything it refuses. */
function allowedAddress(canonical: string): string | undefined {
  try {
    return researchUrl(canonical).href;
  } catch {
    return undefined;
  }
}

const hostAllowed = (host: string): boolean => allowedAddress(`https://${host}/`) !== undefined;

const hostOf = (url: string): string | undefined => {
  try {
    return new URL(url).hostname;
  } catch {
    return undefined;
  }
};

/**
 * The eligible pages that search found for a planet and none of its live recipes uses (and no job of theirs held): the **fresh** pages, the same
 * notion the brief role's candidates are marked with (`chooseCandidatePages`). Only a page the research rule still accepts counts: one whose host
 * left the list is never proposed from. `held` is what the live recipes' jobs froze.
 */
async function freshFoundPages(
  db: Kysely<Database>,
  topicId: string,
  live: readonly { readonly key: string; readonly pages: readonly string[] }[],
) {
  const held = await readCandidatePages(
    db,
    live.map((recipe) => recipe.key),
  );
  const canonical = (url: string) => canonicalPageUrl(url) ?? url;
  const used = new Set([...live.flatMap((recipe) => recipe.pages), ...held.map((page) => page.url)].map(canonical));
  const freshPages = (await readEligibleFoundPages(db, topicId)).filter(
    (page) => allowedAddress(page.url) !== undefined && !used.has(canonical(page.url)),
  ).length;
  return { held, freshPages } as const;
}

/**
 * How many fresh pages (eligible, found by search, used by no recipe of the planet) the planet has now: what the gap loop reads after a look
 * for pages, to brief a shallow planet only when a Scroll can rest on a page its planet has not used (D-458). One short read of the library;
 * no search, no fetch, no write.
 */
export async function countFreshPages(db: Kysely<Database>, topicId: string): Promise<number> {
  const live = (await recipeBookOf(db).all()).filter(
    (recipe) => recipe.topicId === topicId && recipe.status !== 'retired',
  );
  return (await freshFoundPages(db, topicId, live)).freshPages;
}

/** What the library knows of a planet before it asks: its hosts, its angles, the pages it holds, and which of the found ones are fresh. */
async function planOf(db: Kysely<Database>, request: Pick<FindPagesRequest, 'topicId' | 'facetId'>) {
  const catalogue = await readCatalogueIn(db);
  const found = catalogue.concept(request.topicId);
  const topic = found?.kind === 'topic' && !found.retired ? found : undefined;
  if (topic === undefined) return { kind: 'refused', reason: 'topic_unknown' } as const;
  if (request.facetId !== undefined && !topic.facets.some((facet) => facet.id === request.facetId))
    return { kind: 'refused', reason: 'facet_unknown' } as const;
  const systemId = catalogue.systemOf(topic.id);
  const recipes = await recipeBookOf(db).all();
  const own = recipes.filter((recipe) => recipe.topicId === topic.id);
  const live = own.filter((recipe) => recipe.status !== 'retired');
  const hostsOf = (list: typeof recipes) =>
    list.flatMap((recipe) => recipe.pages.map(hostOf)).filter((host): host is string => host !== undefined);
  const hosts = searchHostsOf(
    {
      topic: hostsOf(own),
      system: hostsOf(recipes.filter((recipe) => recipe.systemId === systemId && recipe.topicId !== topic.id)),
    },
    hostAllowed,
  );
  const queries = planQueries({
    topicLabel: topic.label,
    facets: topic.facets.map((facet) => ({
      id: facet.id,
      label: facet.label,
      recipes: live.filter((recipe) => recipe.facetId === facet.id).length,
    })),
    ...(request.facetId === undefined ? {} : { targetFacetId: request.facetId }),
    hosts,
  });
  // A page is known to the planet when any of its recipes (retired ones too) names it, a job of its recipes froze it, a topic grew from it, or
  // an earlier search already read it.
  const { held, freshPages } = await freshFoundPages(db, topic.id, live);
  const canonical = (url: string) => canonicalPageUrl(url) ?? url;
  const known = new Set([
    ...own.flatMap((recipe) => recipe.pages).map(canonical),
    ...held.map((page) => canonical(page.url)),
    ...(await readTopicOriginPages(db, topic.id)).map((page) => canonical(page.url)),
    ...(await readFoundAddresses(db, topic.id)),
  ]);
  return { kind: 'planned', topic, hosts, queries, known, freshPages } as const;
}

/**
 * The find-pages step (#895, D-013, D-414): web search finds new pages for a planet, code reads them, and a page that gives a writer enough
 * becomes a candidate the brief role may propose a recipe from. **Search never adds a host.** Every query is restricted to a host on the
 * research list with `site:`, a result off the list is dropped by code, and every result that is kept is fetched with `fetchResearchPage`,
 * which refuses what is off the list again. A search result's title or snippet is never evidence and never stored: only a page code fetched
 * can be cited, and a recipe's own production job freezes its own copy of it.
 *
 * Per planet and run: at most {@link PAGE_SEARCH_POLICY.queriesPerRun} queries built from catalogue labels and the hosts its recipes use
 * (Wikipedia always), at most {@link PAGE_SEARCH_POLICY.fetchesPerRun} new pages fetched, and no call started after
 * {@link PAGE_SEARCH_POLICY.runSeconds} seconds. A page is new when no recipe of the planet names it, no job of its recipes held it, no topic
 * grew from it and no earlier search read it. It is `eligible` when it passes the same filters as a topic-growth candidate (an article, not a
 * list or a disambiguation) and gives the writer at least the topic-growth policy's evidence passages; otherwise it is `refused` with a code.
 *
 * Provider calls: each query is **reserved in its own short transaction before the call and settled after it** (`research-searches.ts`), the
 * call runs outside any transaction, a day's rows never exceed the cap, one query goes out at most once a UTC day, and nothing is retried. The
 * first search that comes back as an error or with an unknown outcome ends the searching of the run; pages already found are still read.
 * With search off nothing is sent, nothing is fetched and nothing is written.
 */
export function makeFindPages(deps: FindPagesDependencies): FindPages {
  const now = deps.now ?? (() => new Date());

  return async function findPages(request, signal): Promise<FindPagesResult> {
    const plan = await planOf(deps.db, request);
    if (plan.kind === 'refused') return plan;
    const day = utcDayOf(now());
    if (request.dryRun === true)
      return {
        kind: 'dry_run',
        enabled: deps.search !== undefined && deps.dailyCap > 0,
        hosts: plan.hosts,
        queries: plan.queries,
        knownPages: plan.known.size,
        freshPages: plan.freshPages,
        searchesToday: await countSearchesOn(deps.db, day),
        dailyCap: deps.dailyCap,
      };
    const search = deps.search;
    if (search === undefined || deps.dailyCap <= 0) return { kind: 'disabled' };
    if (plan.queries.length === 0) return { kind: 'refused', reason: 'no_query' };
    if (request.onlyIfNeeded === true) {
      if (plan.freshPages > 0)
        return { kind: 'not_needed', reason: 'fresh_pages_waiting', freshPages: plan.freshPages };
      if (await searchedForTopicOn(deps.db, request.topicId, day, request.purpose))
        return { kind: 'not_needed', reason: 'searched_today', freshPages: plan.freshPages };
      if (await lastSearchGaveNothing(deps.db, request.topicId, day, request.purpose, PAGE_SEARCH_POLICY.quietDays))
        return { kind: 'not_needed', reason: 'nothing_new_lately', freshPages: plan.freshPages };
    }
    await sweepSearches(deps.db, now());

    const startedAt = now().getTime();
    /** Why no new call may start: the caller stopped, or the run has used its time. */
    const halted = (): FindPagesStop | undefined =>
      signal.aborted
        ? 'aborted'
        : now().getTime() - startedAt > PAGE_SEARCH_POLICY.runSeconds * 1000
          ? 'deadline'
          : undefined;
    const dropped: Record<ResultDrop, number> = Object.fromEntries(RESULT_DROPS.map((drop) => [drop, 0])) as Record<
      ResultDrop,
      number
    >;
    const counts = {
      searched: 0,
      skipped: 0,
      failed: 0,
      unknown: 0,
      results: 0,
      fetched: 0,
      eligible: 0,
      refused: 0,
      deferred: 0,
    };
    let stopped: FindPagesStop | undefined;
    const toRead: {
      readonly url: string;
      readonly host: string;
      readonly facetId?: string;
      readonly foundBy: string;
    }[] = [];
    const chosen = new Set<string>();
    const known = new Set(plan.known);

    // Searching: one reserved, sent, settled query at a time.
    for (const planned of plan.queries) {
      stopped = halted();
      if (stopped !== undefined) break;
      const queryHash = queryHashOf(request.topicId, planned.query);
      const id = randomUUID();
      const reserved = await reserveSearch(
        deps.db,
        {
          id,
          day,
          purpose: request.purpose,
          queryHash,
          topicId: request.topicId,
          ...(planned.facetId === undefined ? {} : { facetId: planned.facetId }),
          host: planned.host,
        },
        deps.dailyCap,
      );
      if (reserved === 'cap_reached') {
        stopped = 'cap_reached';
        break;
      }
      if (reserved === 'already_searched') {
        counts.skipped += 1;
        continue;
      }
      let outcome: SearchOutcome;
      try {
        outcome = await search(planned.query);
      } catch {
        // `WebSearch` never throws; if one does, the request may have left.
        outcome = { kind: 'unknown', code: 'network_error' };
      }
      counts.searched += 1;
      if (outcome.kind === 'ok') {
        await settleSearch(deps.db, id, { state: 'ok', results: outcome.results.length });
        counts.results += outcome.results.length;
        const picked = pagesToRead(outcome.results, allowedAddress, known, chosen);
        for (const drop of RESULT_DROPS) dropped[drop] += picked.dropped[drop];
        for (const url of picked.urls) {
          const host = hostOf(url);
          if (host === undefined || toRead.length >= PAGE_SEARCH_POLICY.fetchesPerRun) continue;
          chosen.add(url);
          toRead.push({
            url,
            host,
            foundBy: queryHash,
            ...(planned.facetId === undefined ? {} : { facetId: planned.facetId }),
          });
        }
        continue;
      }
      await settleSearch(deps.db, id, {
        state: outcome.kind,
        outcome: outcome.code,
        ...(outcome.status === undefined ? {} : { status: outcome.status }),
      });
      if (outcome.kind === 'failed') counts.failed += 1;
      else counts.unknown += 1;
      stopped = outcome.kind === 'failed' ? 'search_failed' : 'search_unknown';
      break;
    }

    // Reading: every kept result goes through the one research fetch, which refuses what is off the list again.
    // A page read as the place another address moved to is handled then, and is not fetched again when its own turn comes.
    const handled = new Set<string>();
    for (const item of toRead) {
      if (handled.has(item.url)) continue;
      const halt = halted();
      if (halt !== undefined) {
        stopped ??= halt;
        break;
      }
      /** Stores one row; counts a page only when this call stored it (a page already stored for the planet is left as it is). */
      const stored = async (verdict: FoundPageRow['verdict'], pageUrl: string, host: string): Promise<boolean> => {
        const inserted = await recordFoundPage(deps.db, {
          topicId: request.topicId,
          pageUrl,
          ...(item.facetId === undefined ? {} : { facetId: item.facetId }),
          host,
          foundBy: item.foundBy,
          policyVersion: PAGE_SEARCH_POLICY.version,
          checkedAt: now(),
          verdict,
        });
        if (inserted) counts[verdict.status] += 1;
        return inserted;
      };
      let page: ResearchPage;
      try {
        page = await deps.read(item.url);
      } catch (error) {
        // A failure that may pass is not stored, so a later search reads the page again.
        if (transientFailure(error) || !(error instanceof ResearchRefusal)) {
          counts.deferred += 1;
          continue;
        }
        counts.fetched += 1;
        known.add(item.url);
        await stored(
          { status: 'refused', code: error.code.startsWith('page_') ? error.code : `page_${error.code}` },
          item.url,
          item.host,
        );
        continue;
      }
      counts.fetched += 1;
      known.add(item.url);
      // A page that moved is the page it moved to: the address search gave is kept as a refused row, so it is not read again.
      const finalUrl = canonicalPageUrl(page.url) ?? page.url;
      if (finalUrl !== item.url) {
        await stored({ status: 'refused', code: 'redirected' }, item.url, item.host);
        if (
          known.has(finalUrl) ||
          finalUrl.length > PAGE_SEARCH_POLICY.addressMax ||
          !/^https:\/\/[a-z0-9.-]+\//u.test(finalUrl) ||
          seedLinkVerdict(finalUrl) !== 'ok'
        )
          continue;
        known.add(finalUrl);
        handled.add(finalUrl);
      }
      const title = cleanTitle(page.title);
      const passages = evidencePassageCount(page);
      const verdict = candidateVerdict({ title, lead: page.passages[0]?.text ?? '', evidencePassages: passages }, []);
      const host = hostOf(finalUrl) ?? item.host;
      if (verdict.kind === 'eligible') {
        const opening =
          page.passages.find((passage) => passage.text.length >= 40)?.text ?? page.passages[0]?.text ?? '';
        await stored(
          {
            status: 'eligible',
            title: title === '' ? finalUrl : title.slice(0, 300),
            passages,
            excerpt: excerptOf(opening),
          },
          finalUrl,
          host,
        );
      } else {
        await stored(
          { status: 'refused', code: verdict.code, ...(title === '' ? {} : { title: title.slice(0, 300) }), passages },
          finalUrl,
          host,
        );
      }
    }
    return { kind: 'done', ...counts, dropped, ...(stopped === undefined ? {} : { stopped }) };
  };
}
