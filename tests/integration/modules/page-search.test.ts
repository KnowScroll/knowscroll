import { randomUUID } from 'node:crypto';
import { sql } from 'kysely';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import type { Database } from '@knowscroll/backend/infrastructure/postgres';
import {
  countFreshPages,
  fetchResearchPage,
  listSearches,
  makeFindPages,
  writeOffSearch,
  type FindPages,
} from '@knowscroll/backend/modules/content/nest-providers';
import { insideTransaction } from '../../../packages/backend/src/infrastructure/postgres/transaction-marker.js';
import {
  extractResearch,
  type ResearchNetwork,
} from '../../../packages/backend/src/infrastructure/research/public-pages.js';
import type { SearchOutcome } from '../../../packages/backend/src/infrastructure/research/serper.js';
import { recordFoundPage } from '../../../packages/backend/src/modules/content/adapters/research-pages.js';
import { sweepSearches } from '../../../packages/backend/src/modules/content/adapters/research-searches.js';
import { RECIPES } from '../../../packages/backend/src/modules/content/domain/library/index.js';
import { PAGE_SEARCH_POLICY } from '../../../packages/backend/src/modules/content/domain/library/page-search.js';
import { SCROLL_PRODUCTION_V4_VERSION } from '../../../packages/backend/src/modules/content/production/topics.js';
import { createTestDatabase, type TestDatabase } from '../support/database.js';
import { signal } from '../support/fixture-model.js';
import { enableProductionScope } from '../support/generated-scroll.js';
import { releaseOneSnapshot } from '../support/release-one.js';

/**
 * Page search for the gap loop (#895, D-013): web search finds pages, only on the research host list, and code fetches and counts every one
 * before it may be a candidate for a recipe. The search provider and every page are labelled CI fixtures about the invented moon Orrin: no
 * request leaves the process and nothing here is provider output, a real page or product data.
 */

const PLANET = 'earth.tides';
const wiki = (title: string) => `https://en.wikipedia.org/wiki/${title}`;
const KNOWN_RECIPE_PAGE = RECIPES['tides-coasts'].pages[0] as string;
const HELD_PAGE = wiki('Tidal_bore');
const NEW_PAGE = wiki('Tidal_force');
const STUB_PAGE = wiki('Tide_gauge');
const MISSING_PAGE = wiki('Tidal_missing');
const MOVED_PAGE = wiki('Tidal_streams');
const MOVED_TO = wiki('Tidal_stream');
const MOVED_KNOWN = wiki('Tidal_ranges');
const NOAA_PAGE = 'https://oceanservice.noaa.gov/facts/tidal-bores.html';
const SEARCH_TITLE = 'SEARCH RESULT TITLE THAT MUST NEVER BE STORED';

const paragraphs = (title: string, count: number) =>
  Array.from(
    { length: count },
    (_, n) =>
      `Paragraph ${String(n + 1)} of the fixture page ${title} states one invented fact about the tides of the moon Orrin.`,
  );
const article = (title: string, count: number) =>
  `<html><title>${title} - Wikipedia</title><main>${paragraphs(title, count)
    .map((text) => `<p>${text}</p>`)
    .join('')}</main></html>`;

/** The research network of the fixture: pages by address, redirects, and a record of every address that was read. */
function fixtureNetwork() {
  const served = new Map<string, string>();
  const redirects = new Map<string, string>();
  /** An address that answers with this HTTP status instead of what it serves. */
  const statuses = new Map<string, number>();
  /** An address whose connection is reset. */
  const resets = new Set<string>();
  const fetched: string[] = [];
  /** Runs before an address is answered: a stand-in for another run storing the page meanwhile. */
  const hooks = { onRead: undefined as ((url: string) => Promise<void>) | undefined };
  const network: ResearchNetwork = {
    addresses: () => Promise.resolve([{ address: '8.8.8.8', family: 4 }]),
    read: async (url) => {
      fetched.push(url.href);
      await hooks.onRead?.(url.href);
      if (resets.has(url.href)) throw new Error('socket hang up');
      const status = statuses.get(url.href);
      if (status !== undefined) return { status, headers: { 'content-type': 'text/html' }, body: '' };
      const to = redirects.get(url.href);
      if (to !== undefined) return { status: 301, headers: { location: to }, body: '' };
      const body = served.get(url.href);
      return body === undefined
        ? { status: 404, headers: { 'content-type': 'text/html' }, body: '' }
        : { status: 200, headers: { 'content-type': 'text/html; charset=utf-8' }, body };
    },
  };
  return { served, redirects, statuses, resets, fetched, hooks, network };
}

describe('Page search (labelled CI fixtures, real PostgreSQL)', () => {
  let database: TestDatabase<Database>;
  let day = 0;
  /** Each test runs on a UTC day of its own, so one query is never "already searched" by an earlier test. */
  const nextDay = () => {
    day += 1;
    return new Date(Date.UTC(2026, 10, day, 10));
  };
  const dayOf = (at: Date) => at.toISOString().slice(0, 10);

  /** A fixture provider: every query it is sent, and what each one answers. */
  function fakeSearch(answer: (query: string, sent: number) => SearchOutcome | Promise<SearchOutcome>) {
    const queries: string[] = [];
    return {
      queries,
      search: async (query: string): Promise<SearchOutcome> => {
        queries.push(query);
        return answer(query, queries.length);
      },
    };
  }
  const hostOfQuery = (query: string) => /^site:(\S+) /u.exec(query)?.[1] ?? '';
  const results = (...links: string[]) => ({
    kind: 'ok' as const,
    results: links.map((link, index) => ({ title: SEARCH_TITLE, link, position: index + 1 })),
  });

  function finder(options: {
    readonly now: Date;
    readonly search?: ((query: string) => Promise<SearchOutcome>) | undefined;
    readonly dailyCap?: number;
    readonly net?: ReturnType<typeof fixtureNetwork>;
  }): FindPages {
    const net = options.net ?? fixtureNetwork();
    return makeFindPages({
      db: database.db,
      search: options.search,
      read: (url) => fetchResearchPage(url, net.network, () => options.now),
      dailyCap: options.dailyCap ?? 20,
      now: () => options.now,
    });
  }

  /** The ledger's rows, the UTC day as text (a `date` read as a JavaScript date would move with the machine's time zone). */
  const ledger = async () =>
    (
      await sql<{
        id: string;
        day: string;
        purpose: string;
        host: string;
        topic_id: string;
        state: string;
        outcome: string | null;
        http_status: number | null;
        results: number | null;
        written_off_by: string | null;
        written_off_reason: string | null;
      }>`select id, to_char(day, 'YYYY-MM-DD') as day, purpose, host, topic_id, state, outcome, http_status, results,
          written_off_by, written_off_reason from content.research_searches order by created_at, id`.execute(
        database.db,
      )
    ).rows;
  const candidates = () =>
    database.db.selectFrom('content.research_page_candidates').selectAll().orderBy('page_url').execute();

  /** Freezes research on an earlier, finished job of a code recipe of the planet: a page code "already holds". */
  async function holdPage(url: string) {
    const page = extractResearch(article('Tidal bore', 12), url, '2026-11-01T00:00:00.000Z');
    await sql`insert into content.scroll_production_runs
      (id, topic, policy_version, take, target_revision, scope_generation, state, writer_run_id, research, completed_at)
      values (${randomUUID()}, 'tides', ${SCROLL_PRODUCTION_V4_VERSION}, 1, 1, 1, 'rejected', ${randomUUID()},
        ${JSON.stringify([page])}::jsonb, now())`.execute(database.db);
  }

  beforeAll(async () => {
    database = await createTestDatabase<Database>('page_search');
    await enableProductionScope(database.db);
    await holdPage(HELD_PAGE);
  });
  afterAll(async () => {
    await database.drop();
  });

  describe('the plan', () => {
    it('prints the hosts, the queries and what the planet holds, and sends, reads and writes nothing', async () => {
      const now = nextDay();
      const provider = fakeSearch(() => results());
      const net = fixtureNetwork();
      const result = await finder({ now, search: provider.search, net })(
        { topicId: PLANET, purpose: 'operator', dryRun: true },
        signal(),
      );
      expect(result).toMatchObject({ kind: 'dry_run', enabled: true, freshPages: 0, searchesToday: 0, dailyCap: 20 });
      if (result.kind !== 'dry_run') return;
      // Wikipedia first, then the host the planet's own recipes use; every query is restricted to one of them with `site:`.
      expect(result.hosts[0]).toBe('en.wikipedia.org');
      expect(result.hosts).toContain('oceanservice.noaa.gov');
      expect(result.hosts.length).toBeLessThanOrEqual(PAGE_SEARCH_POLICY.hostsPerRun);
      expect(result.queries.length).toBeGreaterThan(0);
      expect(result.queries.length).toBeLessThanOrEqual(PAGE_SEARCH_POLICY.queriesPerRun);
      for (const query of result.queries) {
        expect(result.hosts).toContain(hostOfQuery(query.query));
        expect(query.host).toBe(hostOfQuery(query.query));
      }
      // The recipes' own pages and the held page are known.
      expect(result.knownPages).toBeGreaterThanOrEqual(3);
      expect(provider.queries).toEqual([]);
      expect(net.fetched).toEqual([]);
      expect(await ledger()).toEqual([]);
      expect(await candidates()).toEqual([]);
    });

    it('refuses a planet or a facet the catalogue does not hold', async () => {
      const run = finder({ now: nextDay(), search: fakeSearch(() => results()).search });
      expect(await run({ topicId: 'earth.nothing', purpose: 'operator' }, signal())).toEqual({
        kind: 'refused',
        reason: 'topic_unknown',
      });
      expect(await run({ topicId: PLANET, facetId: 'earth.tides.nothing', purpose: 'operator' }, signal())).toEqual({
        kind: 'refused',
        reason: 'facet_unknown',
      });
    });
  });

  describe('off by default', () => {
    it('does nothing where search is not composed or its cap is 0: no call, no fetch, no row', async () => {
      const net = fixtureNetwork();
      const provider = fakeSearch(() => results(NEW_PAGE));
      const off = finder({ now: nextDay(), search: undefined, net });
      expect(await off({ topicId: PLANET, purpose: 'gap_loop', onlyIfNeeded: true }, signal())).toEqual({
        kind: 'disabled',
      });
      const noCap = finder({ now: nextDay(), search: provider.search, dailyCap: 0, net });
      expect(await noCap({ topicId: PLANET, purpose: 'operator' }, signal())).toEqual({ kind: 'disabled' });
      expect(provider.queries).toEqual([]);
      expect(net.fetched).toEqual([]);
      expect(await ledger()).toEqual([]);
      expect(await candidates()).toEqual([]);
    });
  });

  describe('a run', () => {
    it('keeps only pages on the research host list, fetches each kept page itself, and stores what code counted', async () => {
      const now = nextDay();
      const net = fixtureNetwork();
      net.served.set(NEW_PAGE, article('Tidal force', 12));
      net.served.set(STUB_PAGE, article('Tide gauge', 5));
      net.served.set(MOVED_TO, article('Tidal stream', 10));
      net.served.set(NOAA_PAGE, article('Tidal bores', 11));
      net.redirects.set(MOVED_PAGE, MOVED_TO);
      net.redirects.set(MOVED_KNOWN, KNOWN_RECIPE_PAGE);
      net.served.set(KNOWN_RECIPE_PAGE, article('Tidal range', 12));
      const asked = new Map<string, number>();
      /** Each host answers its first question and knows nothing more. */
      const isFirst = (query: string, host: string): boolean => {
        if (hostOfQuery(query) !== host) return false;
        asked.set(host, (asked.get(host) ?? 0) + 1);
        return asked.get(host) === 1;
      };
      const provider = fakeSearch((query) =>
        isFirst(query, 'en.wikipedia.org')
          ? results(
              NEW_PAGE,
              STUB_PAGE,
              'https://www.reddit.com/r/tides/comments/abc/what_are_tides/',
              'https://example.com/tides',
              wiki('Category:Tides'),
              KNOWN_RECIPE_PAGE,
              HELD_PAGE,
              `${NEW_PAGE}#History`,
              MISSING_PAGE,
              MOVED_PAGE,
              MOVED_KNOWN,
            )
          : isFirst(query, 'oceanservice.noaa.gov')
            ? results(NOAA_PAGE)
            : results(),
      );
      const result = await finder({ now, search: provider.search, net })(
        { topicId: PLANET, purpose: 'operator' },
        signal(),
      );
      expect(result.kind).toBe('done');
      if (result.kind !== 'done') return;
      expect(result.stopped).toBeUndefined();
      expect(result.searched).toBe(provider.queries.length);
      expect(result.dropped).toMatchObject({ off_list: 2, not_an_article: 1, known: 2, duplicate: 1 });

      // Every query was restricted to a host of the research list.
      expect(provider.queries.length).toBeGreaterThan(0);
      const hosts = await finder({ now, search: undefined })(
        { topicId: PLANET, purpose: 'operator', dryRun: true },
        signal(),
      );
      expect(hosts.kind === 'dry_run' ? hosts.hosts : []).toEqual(
        expect.arrayContaining(provider.queries.map(hostOfQuery)),
      );
      // A result off the list, a namespace page, a known page and a duplicate are never fetched; the rest are fetched by code.
      expect(net.fetched).toContain(NEW_PAGE);
      expect(
        net.fetched.some((url) => url.includes('reddit') || url.includes('example.com') || url.includes('Category')),
      ).toBe(false);
      expect(net.fetched).not.toContain(HELD_PAGE);
      expect(net.fetched.filter((url) => url === NEW_PAGE)).toHaveLength(1);
      // The known page is read once, only as the place a moved page ends.
      expect(net.fetched.filter((url) => url === KNOWN_RECIPE_PAGE)).toHaveLength(1);

      const rows = await candidates();
      const byUrl = new Map(rows.map((row) => [row.page_url, row]));
      expect(byUrl.get(NEW_PAGE)).toMatchObject({
        status: 'eligible',
        verdict: 'ok',
        passage_count: 12,
        topic_id: PLANET,
      });
      expect(byUrl.get(NEW_PAGE)?.title).toBe('Tidal force');
      expect(byUrl.get(NEW_PAGE)?.excerpt).toContain('Paragraph 1 of the fixture page Tidal force');
      expect(byUrl.get(STUB_PAGE)).toMatchObject({ status: 'refused', verdict: 'stub', passage_count: 5 });
      expect(byUrl.get(MISSING_PAGE)).toMatchObject({ status: 'refused', verdict: 'page_http_refused' });
      // A page that moved is stored as the page it moved to, and the address search gave is kept as a refusal so it is not read again.
      expect(byUrl.get(MOVED_TO)).toMatchObject({ status: 'eligible', passage_count: 10 });
      expect(byUrl.get(MOVED_PAGE)).toMatchObject({ status: 'refused', verdict: 'redirected' });
      expect(byUrl.get(MOVED_KNOWN)).toMatchObject({ status: 'refused', verdict: 'redirected' });
      expect(byUrl.has(KNOWN_RECIPE_PAGE)).toBe(false);
      expect(byUrl.get(NOAA_PAGE)).toMatchObject({ status: 'eligible', host: 'oceanservice.noaa.gov' });
      expect(rows.every((row) => row.found_by.length === 64 && row.policy_version === PAGE_SEARCH_POLICY.version)).toBe(
        true,
      );
      expect(result.eligible).toBe(3);

      // The ledger holds one settled row for each query, with no query text; neither table holds a search result's title or snippet.
      const searches = await ledger();
      expect(searches).toHaveLength(provider.queries.length);
      expect(searches.every((row) => row.state === 'ok' && row.purpose === 'operator' && row.day === dayOf(now))).toBe(
        true,
      );
      expect(searches.map((row) => row.results)).toContain(11);
      const dump = JSON.stringify([searches, rows]);
      expect(dump).not.toContain(SEARCH_TITLE);
      expect(dump).not.toContain('site:');

      // The same run again the same day sends nothing: every query already went out, and every page is known.
      const again = fakeSearch(() => results(NEW_PAGE));
      const repeated = await finder({ now, search: again.search, net })(
        { topicId: PLANET, purpose: 'operator' },
        signal(),
      );
      expect(again.queries).toEqual([]);
      expect(repeated).toMatchObject({ kind: 'done', searched: 0, skipped: provider.queries.length, fetched: 0 });
      expect(await ledger()).toHaveLength(provider.queries.length);
    });

    it('does not store a page whose fetch failed in a way that may pass, so a later run reads it again; a page that is gone is stored', async () => {
      const net = fixtureNetwork();
      const busy = wiki('Tidal_busy_429');
      const broken = wiki('Tidal_broken_503');
      const reset = wiki('Tidal_reset');
      const gone = wiki('Tidal_gone_404');
      const removed = wiki('Tidal_removed_410');
      const forbidden = wiki('Tidal_refused_403');
      net.statuses.set(busy, 429);
      net.statuses.set(broken, 503);
      net.resets.add(reset);
      net.statuses.set(gone, 404);
      net.statuses.set(removed, 410);
      net.statuses.set(forbidden, 403);
      const provider = fakeSearch((query) =>
        hostOfQuery(query) === 'en.wikipedia.org' ? results(busy, broken, reset, gone, removed, forbidden) : results(),
      );
      const first = await finder({ now: nextDay(), search: provider.search, net })(
        { topicId: PLANET, purpose: 'operator' },
        signal(),
      );
      expect(first).toMatchObject({ kind: 'done', deferred: 3, fetched: 3, refused: 3, eligible: 0 });
      const stored = new Map((await candidates()).map((row) => [row.page_url, row]));
      // Only what is gone or refused for good is stored.
      expect([busy, broken, reset].filter((url) => stored.has(url))).toEqual([]);
      expect(stored.get(gone)).toMatchObject({ status: 'refused', verdict: 'page_http_refused' });
      expect(stored.get(removed)).toMatchObject({ status: 'refused', verdict: 'page_http_refused' });
      expect(stored.get(forbidden)).toMatchObject({ status: 'refused', verdict: 'page_http_refused' });

      // Another day the host is well again: the three are read, and the three that are gone are not read again.
      for (const url of [busy, broken, reset]) {
        net.statuses.delete(url);
        net.resets.delete(url);
        net.served.set(url, article(`Tidal page ${url.slice(-3)}`, 12));
      }
      net.fetched.length = 0;
      const second = await finder({ now: nextDay(), search: provider.search, net })(
        { topicId: PLANET, purpose: 'operator' },
        signal(),
      );
      expect(second).toMatchObject({ kind: 'done', deferred: 0, fetched: 3, eligible: 3, refused: 0 });
      expect([...net.fetched].sort()).toEqual([busy, broken, reset].sort());
      const after = new Map((await candidates()).map((row) => [row.page_url, row]));
      for (const url of [busy, broken, reset]) expect(after.get(url)).toMatchObject({ status: 'eligible' });
    });

    it('does not fetch a page twice when a redirect lands on an address that is already queued', async () => {
      const net = fixtureNetwork();
      const moved = wiki('Tidal_moved_queue');
      const target = wiki('Tidal_target_queue');
      net.redirects.set(moved, target);
      net.served.set(target, article('Tidal target queue', 12));
      const provider = fakeSearch((query) =>
        hostOfQuery(query) === 'en.wikipedia.org' ? results(moved, target) : results(),
      );
      const result = await finder({ now: nextDay(), search: provider.search, net })(
        { topicId: PLANET, purpose: 'operator' },
        signal(),
      );
      expect(result).toMatchObject({ kind: 'done', fetched: 1, eligible: 1 });
      // The moved address is read, and so is where it lands, once each, and the queued address is not read in its turn.
      expect(net.fetched.filter((url) => url === target)).toHaveLength(1);
      expect(net.fetched.filter((url) => url === moved)).toHaveLength(1);
      const stored = new Map((await candidates()).map((row) => [row.page_url, row]));
      expect(stored.get(moved)).toMatchObject({ status: 'refused', verdict: 'redirected' });
      expect(stored.get(target)).toMatchObject({ status: 'eligible' });
    });

    it('counts a page eligible only when its row was stored: a page another run stored meanwhile is not counted again', async () => {
      const net = fixtureNetwork();
      const raced = wiki('Tidal_raced_run');
      net.served.set(raced, article('Tidal raced run', 12));
      net.hooks.onRead = async (url) => {
        if (url !== raced) return;
        await recordFoundPage(database.db, {
          topicId: PLANET,
          pageUrl: raced,
          host: 'en.wikipedia.org',
          foundBy: 'f'.repeat(64),
          policyVersion: PAGE_SEARCH_POLICY.version,
          checkedAt: new Date(),
          verdict: { status: 'eligible', title: 'Tidal raced run', passages: 12, excerpt: 'Stored by the other run.' },
        });
      };
      const provider = fakeSearch((query) => (hostOfQuery(query) === 'en.wikipedia.org' ? results(raced) : results()));
      const result = await finder({ now: nextDay(), search: provider.search, net })(
        { topicId: PLANET, purpose: 'operator' },
        signal(),
      );
      expect(result).toMatchObject({ kind: 'done', fetched: 1, eligible: 0, refused: 0 });
      expect((await candidates()).filter((row) => row.page_url === raced)).toHaveLength(1);
    });

    it('reserves the search before the call, outside any transaction, and settles it after', async () => {
      const now = nextDay();
      const during: { reserved: number; inTransaction: boolean }[] = [];
      const provider = fakeSearch(async () => {
        const { rows } = await sql<{
          n: string;
        }>`select count(*) as n from content.research_searches where state = 'reserved'`.execute(database.db);
        during.push({ reserved: Number(rows[0]!.n), inTransaction: insideTransaction() });
        return results();
      });
      await finder({ now, search: provider.search })({ topicId: PLANET, purpose: 'gap_loop' }, signal());
      expect(during.length).toBeGreaterThan(0);
      expect(during.every((call) => call.reserved === 1 && !call.inTransaction)).toBe(true);
      expect((await ledger()).filter((row) => row.day === dayOf(now)).every((row) => row.state === 'ok')).toBe(true);
    });

    it('stops at the day’s cap and counts every search of the day against it, whoever asked', async () => {
      const now = nextDay();
      const provider = fakeSearch(() => results());
      const first = await finder({ now, search: provider.search, dailyCap: 2 })(
        { topicId: PLANET, purpose: 'operator' },
        signal(),
      );
      expect(first).toMatchObject({ kind: 'done', searched: 2, stopped: 'cap_reached' });
      expect(provider.queries).toHaveLength(2);
      // Another purpose and another facet add other queries, but the cap is the day's, not the run's.
      const other = fakeSearch(() => results());
      const second = await finder({ now, search: other.search, dailyCap: 2 })(
        { topicId: PLANET, facetId: 'earth.tides.coasts', purpose: 'gap_loop' },
        signal(),
      );
      expect(other.queries).toEqual([]);
      expect(second).toMatchObject({ kind: 'done', searched: 0, stopped: 'cap_reached' });
      expect((await listSearches(database.db, { day: dayOf(now) })).counts).toEqual({ ok: 2 });
    });

    it('never exceeds the cap when runs race for the last searches', async () => {
      const now = nextDay();
      const provider = fakeSearch(async () => {
        await new Promise((resolve) => setTimeout(resolve, 5));
        return results();
      });
      const facets = ['earth.tides.forcing', 'earth.tides.alignment', 'earth.tides.coasts'];
      await Promise.all(
        facets.map((facetId) =>
          finder({ now, search: provider.search, dailyCap: 3 })(
            { topicId: PLANET, facetId, purpose: 'operator' },
            signal(),
          ),
        ),
      );
      const rows = (await ledger()).filter((row) => row.day === dayOf(now));
      expect(rows).toHaveLength(3);
      expect(provider.queries).toHaveLength(3);
    });

    it('ends the searching at the first error, records its code and status, and still reads the pages it already found', async () => {
      const now = nextDay();
      const net = fixtureNetwork();
      const found = wiki('Tidal_failure_case');
      net.served.set(found, article('Tidal failure case', 12));
      const provider = fakeSearch((_query, sent) =>
        sent === 1 ? results(found) : { kind: 'failed', code: 'rate_limited', status: 429 },
      );
      const result = await finder({ now, search: provider.search, net })(
        { topicId: PLANET, purpose: 'operator' },
        signal(),
      );
      expect(result).toMatchObject({ kind: 'done', searched: 2, failed: 1, stopped: 'search_failed', eligible: 1 });
      expect(provider.queries).toHaveLength(2);
      const rows = (await ledger()).filter((row) => row.day === dayOf(now));
      expect(rows.map((row) => row.state)).toEqual(['ok', 'failed']);
      expect(rows[1]).toMatchObject({ outcome: 'rate_limited', http_status: 429, results: null });
    });

    it('records an outcome that is unknown, never sends that query again, and lets an operator write it off', async () => {
      const now = nextDay();
      const provider = fakeSearch(() => ({ kind: 'unknown', code: 'timeout' }));
      const first = await finder({ now, search: provider.search })({ topicId: PLANET, purpose: 'operator' }, signal());
      expect(first).toMatchObject({ kind: 'done', searched: 1, unknown: 1, stopped: 'search_unknown' });
      const [row] = (await ledger()).filter((entry) => entry.day === dayOf(now));
      expect(row).toMatchObject({ state: 'unknown', outcome: 'timeout' });
      // The same day again: the unknown query is not sent, whatever else is asked.
      const again = fakeSearch(() => results());
      await finder({ now, search: again.search })({ topicId: PLANET, purpose: 'operator' }, signal());
      expect(again.queries).not.toContain(provider.queries[0]);
      // A write-off needs an unknown search; it records who and why and changes nothing else.
      expect(await writeOffSearch(database.db, randomUUID(), 'cli:test', 'nothing found')).toBe('not_found');
      expect(await writeOffSearch(database.db, row!.id, 'cli:test', 'the provider logs show no query')).toBe(
        'written_off',
      );
      expect(await writeOffSearch(database.db, row!.id, 'cli:test', 'again')).toBe('not_unknown');
      const settled = (await ledger()).find((entry) => entry.id === row!.id);
      expect(settled).toMatchObject({
        state: 'written_off',
        outcome: 'timeout',
        written_off_by: 'cli:test',
        written_off_reason: 'the provider logs show no query',
      });
    });

    it('turns a reservation that was never settled into an unknown search, and deletes rows past their retention', async () => {
      const now = nextDay();
      const stale = randomUUID();
      const old = randomUUID();
      await sql`insert into content.research_searches (id, day, purpose, query_hash, topic_id, host, state, created_at)
        values (${stale}::uuid, ${dayOf(now)}::date, 'gap_loop', ${'a'.repeat(64)}, ${PLANET}, 'en.wikipedia.org', 'reserved', ${new Date(now.getTime() - 3_600_000)})`.execute(
        database.db,
      );
      await sql`insert into content.research_searches (id, day, purpose, query_hash, topic_id, host, state, results, settled_at, created_at)
        values (${old}::uuid, '2026-07-01', 'gap_loop', ${'b'.repeat(64)}, ${PLANET}, 'en.wikipedia.org', 'ok', 3, now(), '2026-07-01')`.execute(
        database.db,
      );
      expect(await sweepSearches(database.db, now)).toEqual({ abandoned: 1, purged: 1 });
      const rows = await ledger();
      expect(rows.find((row) => row.id === stale)).toMatchObject({ state: 'unknown', outcome: 'abandoned' });
      expect(rows.some((row) => row.id === old)).toBe(false);
    });

    it('keeps the gap loop from asking again for seven days after an answered look that stored no page, and for nothing else', async () => {
      const now = nextDay();
      const daysAgo = (days: number) => dayOf(new Date(now.getTime() - days * 86_400_000));
      const [, , , quiet, found, boundary, past, failed, unknown] = releaseOneSnapshot()
        .all()
        .filter((concept) => concept.kind === 'topic' && concept.id !== PLANET)
        .map((concept) => concept.id);
      const hash = () => randomUUID().replaceAll('-', '').repeat(2);
      const answered = (topicId: string, day: string) =>
        sql`insert into content.research_searches (id, day, purpose, query_hash, topic_id, host, state, results, settled_at)
          values (${randomUUID()}::uuid, ${day}::date, 'gap_loop', ${hash()}, ${topicId}, 'en.wikipedia.org', 'ok', 4, now())`.execute(
          database.db,
        );
      const unanswered = (topicId: string, day: string, state: 'failed' | 'unknown', outcome: string) =>
        sql`insert into content.research_searches (id, day, purpose, query_hash, topic_id, host, state, outcome, settled_at)
          values (${randomUUID()}::uuid, ${day}::date, 'gap_loop', ${hash()}, ${topicId}, 'en.wikipedia.org', ${state}, ${outcome}, now())`.execute(
          database.db,
        );
      await answered(quiet!, daysAgo(3));
      await answered(found!, daysAgo(3));
      await answered(boundary!, daysAgo(7));
      await answered(past!, daysAgo(8));
      // A search that failed, and one whose outcome is unknown, tell nothing about what the provider holds: they never keep a planet waiting.
      await unanswered(failed!, daysAgo(3), 'failed', 'rate_limited');
      await unanswered(unknown!, daysAgo(3), 'unknown', 'abandoned');
      // An answered look three days ago that stored a page since (here a refused one: nothing waits, but something was found).
      await recordFoundPage(database.db, {
        topicId: found!,
        pageUrl: wiki('Found_since_the_look'),
        host: 'en.wikipedia.org',
        foundBy: 'e'.repeat(64),
        policyVersion: PAGE_SEARCH_POLICY.version,
        checkedAt: new Date(now.getTime() - 2 * 86_400_000),
        verdict: { status: 'refused', code: 'stub', passages: 3 },
      });
      const provider = fakeSearch(() => results());
      const run = finder({ now, search: provider.search });
      const gapLoop = (topicId: string) => run({ topicId, purpose: 'gap_loop', onlyIfNeeded: true }, signal());
      const waiting = { kind: 'not_needed', reason: 'nothing_new_lately', freshPages: 0 };
      expect(await gapLoop(quiet!)).toEqual(waiting);
      // The window is seven whole days: a look seven days ago still counts, a look eight days ago does not.
      expect(await gapLoop(boundary!)).toEqual(waiting);
      expect(provider.queries).toEqual([]);
      for (const topicId of [found!, past!, failed!, unknown!])
        expect(await gapLoop(topicId), topicId).toMatchObject({ kind: 'done' });
      // An operator is held to none of it.
      expect(await run({ topicId: quiet!, purpose: 'operator' }, signal())).toMatchObject({ kind: 'done' });
    });

    it('does not let an eligible page whose host left the list keep a planet from being looked for', async () => {
      const now = nextDay();
      const [, , , , , , , , , stalled] = releaseOneSnapshot()
        .all()
        .filter((concept) => concept.kind === 'topic' && concept.id !== PLANET)
        .map((concept) => concept.id);
      await recordFoundPage(database.db, {
        topicId: stalled!,
        pageUrl: 'https://www.example.org/was-on-the-list',
        host: 'www.example.org',
        foundBy: 'a'.repeat(64),
        policyVersion: PAGE_SEARCH_POLICY.version,
        checkedAt: now,
        verdict: { status: 'eligible', title: 'Off the list', passages: 12, excerpt: 'Its host is not on the list.' },
      });
      const provider = fakeSearch(() => results());
      const result = await finder({ now, search: provider.search })(
        { topicId: stalled!, purpose: 'gap_loop', onlyIfNeeded: true },
        signal(),
      );
      expect(result).toMatchObject({ kind: 'done' });
      expect(provider.queries.length).toBeGreaterThan(0);
      const plan = await finder({ now, search: undefined })(
        { topicId: stalled!, purpose: 'operator', dryRun: true },
        signal(),
      );
      expect(plan).toMatchObject({ kind: 'dry_run', freshPages: 0 });
    });

    it('has the gap loop look once a day, and not at all while an unused page found by search waits', async () => {
      const now = nextDay();
      const [, waiting, searched] = releaseOneSnapshot()
        .all()
        .filter((concept) => concept.kind === 'topic' && concept.id !== PLANET)
        .map((concept) => concept.id);
      const net = fixtureNetwork();
      const found = wiki('Tidal_gap_loop_case');
      net.served.set(found, article('Tidal gap loop case', 12));
      const provider = fakeSearch(() => results(found));
      const run = finder({ now, search: provider.search, net });

      // A planet with an eligible page nobody uses yet is not looked for again.
      await recordFoundPage(database.db, {
        topicId: waiting!,
        pageUrl: wiki('Waiting_page'),
        host: 'en.wikipedia.org',
        foundBy: 'd'.repeat(64),
        policyVersion: PAGE_SEARCH_POLICY.version,
        checkedAt: now,
        verdict: { status: 'eligible', title: 'Waiting page', passages: 10, excerpt: 'It waits.' },
      });
      expect(await run({ topicId: waiting!, purpose: 'gap_loop', onlyIfNeeded: true }, signal())).toEqual({
        kind: 'not_needed',
        reason: 'fresh_pages_waiting',
        freshPages: 1,
      });
      expect(provider.queries).toEqual([]);

      // A planet with none is looked for once; the same day again it is not.
      const first = await run({ topicId: searched!, purpose: 'gap_loop', onlyIfNeeded: true }, signal());
      expect(first).toMatchObject({ kind: 'done', eligible: 1 });
      const sent = provider.queries.length;
      expect(sent).toBeGreaterThan(0);
      // The page it found is a candidate now, so the planet is not "short of pages" any more either way.
      expect(await run({ topicId: searched!, purpose: 'gap_loop', onlyIfNeeded: true }, signal())).toMatchObject({
        kind: 'not_needed',
      });
      expect(provider.queries).toHaveLength(sent);
      // An operator is not held to either rule.
      expect(await run({ topicId: searched!, purpose: 'operator' }, signal())).toMatchObject({
        kind: 'done',
        searched: 0,
      });
    });

    it('counts the fresh pages of a planet as the dry run and the brief role see them: eligible, still on the list, and used by no recipe of the planet', async () => {
      const now = nextDay();
      const [, , , , , , , , , , , counted] = releaseOneSnapshot()
        .all()
        .filter((concept) => concept.kind === 'topic' && concept.id !== PLANET)
        .map((concept) => concept.id);
      const store = (pageUrl: string, host: string, verdict: Parameters<typeof recordFoundPage>[1]['verdict']) =>
        recordFoundPage(database.db, {
          topicId: counted!,
          pageUrl,
          host,
          foundBy: 'c'.repeat(64),
          policyVersion: PAGE_SEARCH_POLICY.version,
          checkedAt: now,
          verdict,
        });
      const eligible = { status: 'eligible', title: 'A page', passages: 12, excerpt: 'It is there.' } as const;
      expect(await countFreshPages(database.db, counted!)).toBe(0);
      await store(wiki('Counted_one'), 'en.wikipedia.org', eligible);
      await store(wiki('Counted_two'), 'en.wikipedia.org', eligible);
      // A refused page and a page whose host left the list never count.
      await store(wiki('Counted_refused'), 'en.wikipedia.org', { status: 'refused', code: 'page_too_short' });
      await store('https://www.example.org/was-on-the-list', 'www.example.org', eligible);
      expect(await countFreshPages(database.db, counted!)).toBe(2);
      const plan = await finder({ now, search: undefined })(
        { topicId: counted!, purpose: 'operator', dryRun: true },
        signal(),
      );
      expect(plan).toMatchObject({ kind: 'dry_run', freshPages: 2 });
      // A page a recipe of the planet names, or a job of its recipes held, is not fresh (earth.tides holds both kinds): storing them adds nothing.
      const before = await countFreshPages(database.db, PLANET);
      await recordFoundPage(database.db, {
        topicId: PLANET,
        pageUrl: KNOWN_RECIPE_PAGE,
        host: 'en.wikipedia.org',
        foundBy: 'c'.repeat(64),
        policyVersion: PAGE_SEARCH_POLICY.version,
        checkedAt: now,
        verdict: eligible,
      });
      await recordFoundPage(database.db, {
        topicId: PLANET,
        pageUrl: HELD_PAGE,
        host: 'en.wikipedia.org',
        foundBy: 'c'.repeat(64),
        policyVersion: PAGE_SEARCH_POLICY.version,
        checkedAt: now,
        verdict: eligible,
      });
      expect(await countFreshPages(database.db, PLANET)).toBe(before);
    });
  });
});
