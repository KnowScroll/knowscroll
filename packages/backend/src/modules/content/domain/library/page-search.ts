import { seedLinkVerdict } from '../catalogue/topic-growth.js';

/**
 * Finding new research pages for a planet by web search (#895, D-013, D-414), pure: which hosts to search, what to ask, and which of the
 * results may be read at all. Nothing here reads the clock, a database, a network or a model. **Search never adds a host**: every query
 * is restricted to a host on the research list with `site:`, and a result is kept only if code's own URL rule (`researchUrl`, passed in as
 * `allow`) accepts it; whatever the provider returns off the list is dropped by code, and every kept result is still fetched by
 * `fetchResearchPage`, which refuses what is off the list again. A search snippet is never evidence: only a page code fetched and froze can
 * be cited, so this file never sees one.
 */

/** Every number the step reads, in one place. The version is recorded on every page candidate row. */
export const PAGE_SEARCH_POLICY = Object.freeze({
  version: 'page-search.v1',
  /** The hosts one run searches, Wikipedia first. */
  hostsPerRun: 3,
  /** The queries one run sends at most, however many hosts and angles there are. */
  queriesPerRun: 4,
  /** The angles of a planet one run asks about besides the planet itself: the facets that have fewest recipes, or the one asked for. */
  facetsPerRun: 2,
  /** The new pages one run fetches at most. A result code has not read is a network wait. */
  fetchesPerRun: 6,
  /** No search or fetch starts after a run has been going this long. */
  runSeconds: 150,
  /** One fetch at its worst: DNS (10 s) and up to four hops of a request (20 s each), as the research reader bounds it. */
  worstCallSeconds: 120,
  /** After a look for a planet that stored no page, the gap loop does not look for it again for this many UTC days. */
  quietDays: 7,
  /** The longest a label may be as a search term. */
  termChars: 80,
  /** The longest address a candidate may have (the table's limit). */
  addressMax: 300,
});

/** The most seconds one run can take: the time it may start a call in, and the longest the last call can last. A queue's claim must outlast it. */
export const FIND_PAGES_WORST_SECONDS = PAGE_SEARCH_POLICY.runSeconds + PAGE_SEARCH_POLICY.worstCallSeconds;

/** The host a search always includes: articles there pass the page extractor, and the research list names it first. */
export const WIKIPEDIA_HOST = 'en.wikipedia.org';

/**
 * Hosts a search never uses. An arXiv page is one abstract, so it never gives the writer the passages a candidate needs, and the fetch
 * refuses every path but `/abs/` anyway.
 */
const NEVER_SEARCHED: ReadonlySet<string> = new Set(['arxiv.org']);

/** What a topic's own recipes and its system's recipes use, one entry for each page they name: the hosts of their pages. */
export interface HostUsage {
  readonly topic: readonly string[];
  readonly system: readonly string[];
}

/**
 * The hosts one run searches: Wikipedia first, then the other hosts the topic's own recipes use, then the other hosts its system's
 * recipes use, the most used first (ties by name), each at most once and at most {@link PAGE_SEARCH_POLICY.hostsPerRun}. `allowed` is
 * the research host rule: a host it refuses is never searched.
 */
export function searchHostsOf(usage: HostUsage, allowed: (host: string) => boolean): readonly string[] {
  const ranked = (hosts: readonly string[]): readonly string[] => {
    const counts = new Map<string, number>();
    for (const host of hosts) counts.set(host, (counts.get(host) ?? 0) + 1);
    return [...counts.keys()].sort((a, b) => (counts.get(b) ?? 0) - (counts.get(a) ?? 0) || (a < b ? -1 : 1));
  };
  const chosen: string[] = [];
  for (const host of [WIKIPEDIA_HOST, ...ranked(usage.topic), ...ranked(usage.system)]) {
    if (chosen.includes(host) || NEVER_SEARCHED.has(host) || !allowed(host)) continue;
    chosen.push(host);
    if (chosen.length >= PAGE_SEARCH_POLICY.hostsPerRun) break;
  }
  return chosen;
}

/**
 * What a label gives a search: its words, without operators, quotes or punctuation a search engine would read as syntax. A word may keep a
 * hyphen or an apostrophe inside it, but not at its ends (a leading hyphen is the engine's "not"), and the engine's own `OR` and `AND` are
 * dropped.
 */
export function termOf(label: string): string {
  return label
    .normalize('NFKC')
    .replace(/[^\p{L}\p{N}\s'-]/gu, ' ')
    .split(/\s+/u)
    .map((word) => word.replace(/^[-']+|[-']+$/gu, ''))
    .filter((word) => word !== '' && word !== 'OR' && word !== 'AND')
    .join(' ')
    .slice(0, PAGE_SEARCH_POLICY.termChars)
    .trim();
}

/** One query code would send: the host it is restricted to, the facet it asks about (none for the planet as a whole) and the text. */
export interface PlannedQuery {
  readonly host: string;
  readonly facetId?: string;
  readonly query: string;
}

export interface SearchPlanInput {
  readonly topicLabel: string;
  readonly facets: readonly { readonly id: string; readonly label: string; readonly recipes: number }[];
  /** The facet a gap is about; its query comes first. */
  readonly targetFacetId?: string;
  readonly hosts: readonly string[];
}

/**
 * The queries of a run, built only from catalogue labels and hosts, one for each angle and host: `site:<host> <planet> <facet>`. The
 * angles come in this order: the facet the gap is about, the planet as a whole, then the facets that have fewest recipes. Hosts take turns
 * within an angle, so a run with few queries still reaches every host; at most {@link PAGE_SEARCH_POLICY.queriesPerRun}. Pure and
 * deterministic: the same input gives the same queries, which is what makes a query's one-a-day identity stable.
 */
export function planQueries(input: SearchPlanInput): readonly PlannedQuery[] {
  const topic = termOf(input.topicLabel);
  if (topic === '' || input.hosts.length === 0) return [];
  const target = input.facets.find((facet) => facet.id === input.targetFacetId);
  const others = input.facets
    .filter((facet) => facet.id !== target?.id)
    .sort((a, b) => a.recipes - b.recipes || (a.id < b.id ? -1 : 1));
  const facets = (target === undefined ? others : [target, ...others]).slice(0, PAGE_SEARCH_POLICY.facetsPerRun);
  const angles: readonly { readonly facetId?: string; readonly terms: string }[] = [
    ...(target === undefined ? [] : [{ facetId: target.id, terms: `${topic} ${termOf(target.label)}` }]),
    // The planet as a whole comes before a facet nobody asked for: it finds the pages that are about the whole subject.
    { terms: topic },
    ...facets
      .filter((facet) => facet.id !== target?.id)
      .map((facet) => ({ facetId: facet.id, terms: `${topic} ${termOf(facet.label)}` })),
  ];
  const planned: PlannedQuery[] = [];
  const seen = new Set<string>();
  for (const angle of angles)
    for (const host of input.hosts) {
      const query = `site:${host} ${angle.terms.trim()}`;
      if (seen.has(query)) continue;
      seen.add(query);
      planned.push({ host, ...(angle.facetId === undefined ? {} : { facetId: angle.facetId }), query });
    }
  return planned.slice(0, PAGE_SEARCH_POLICY.queriesPerRun);
}

/** An address as pages are compared and stored: without its fragment, and without the trailing slash of a path (the root keeps its own). */
export function canonicalPageUrl(raw: string): string | undefined {
  let url: URL;
  try {
    url = new URL(raw);
  } catch {
    return undefined;
  }
  url.hash = '';
  if (url.pathname.length > 1 && url.pathname.endsWith('/')) url.pathname = url.pathname.slice(0, -1);
  return url.href;
}

/** Why a search result was not kept. Counts only. */
export const RESULT_DROPS = ['off_list', 'too_long', 'not_an_article', 'known', 'duplicate'] as const;
export type ResultDrop = (typeof RESULT_DROPS)[number];

/**
 * The results of one search that may be fetched, in the order the search gave them. A result is kept only when the research URL rule
 * (`allow`: the address in the form it would be fetched, or `undefined` for a host not on the list, a query, a port, a credential or
 * the wrong scheme) accepts it, it fits the table, its address does not show it is no article (a namespace, a disambiguation or a list,
 * as `seedLinkVerdict` reads it), it is not already known to the planet and it has not come up before in this run. Everything else is
 * counted by the reason and dropped. `known` holds addresses in canonical form.
 */
export function pagesToRead(
  results: readonly { readonly link: string }[],
  allow: (canonical: string) => string | undefined,
  known: ReadonlySet<string>,
  alreadyChosen: ReadonlySet<string> = new Set(),
): { readonly urls: readonly string[]; readonly dropped: Readonly<Record<ResultDrop, number>> } {
  const dropped: Record<ResultDrop, number> = { off_list: 0, too_long: 0, not_an_article: 0, known: 0, duplicate: 0 };
  const urls: string[] = [];
  for (const result of results) {
    const canonical = canonicalPageUrl(result.link);
    const allowed = canonical === undefined ? undefined : allow(canonical);
    if (allowed === undefined) {
      dropped.off_list += 1;
      continue;
    }
    if (allowed.length > PAGE_SEARCH_POLICY.addressMax || !/^https:\/\/[a-z0-9.-]+\//u.test(allowed)) {
      dropped.too_long += 1;
      continue;
    }
    if (seedLinkVerdict(allowed) !== 'ok') {
      dropped.not_an_article += 1;
      continue;
    }
    if (known.has(allowed)) {
      dropped.known += 1;
      continue;
    }
    if (alreadyChosen.has(allowed) || urls.includes(allowed)) {
      dropped.duplicate += 1;
      continue;
    }
    urls.push(allowed);
  }
  return { urls, dropped };
}

/**
 * A page code holds for a planet, as the brief role is shown it: the address, the title, how many evidence passages it gives the
 * writer and a short opening. `fresh` marks a page that search found and no recipe of the planet uses yet. `jobs` is how many of the
 * planet's recent production jobs held it (0 for a page search found and nothing has used).
 */
export interface PageCandidate {
  readonly url: string;
  readonly title: string;
  readonly passages: number;
  readonly excerpt: string;
  readonly fresh?: boolean;
  readonly jobs?: number;
}

/** How many pages the brief role is shown: a planet has few recipes and the context stays small. */
export const MAX_CANDIDATE_PAGES = 8;

/**
 * The pages a recipe proposal may rest on (#895): the pages the planet's production jobs froze (`held`), the page a grown topic came
 * from (`origin`) and the pages search found and code read (`found`, newest first). A found page that no recipe of the planet names (`used`
 * holds the addresses that do or that a job held) is **fresh**: it is listed first, newest first, marked as not yet used, so the brief role
 * can choose it. The rest are the old pages, the most used first, and only as many as fit under {@link MAX_CANDIDATE_PAGES}. With nothing
 * fresh the answer is exactly what the planet's held pages and origin pages were before search existed (the held pages in the order the
 * jobs gave them, then the origin pages), unbounded, as the check has always read them. Pure.
 */
export function chooseCandidatePages(input: {
  readonly held: readonly PageCandidate[];
  readonly origin: readonly PageCandidate[];
  readonly found: readonly PageCandidate[];
  readonly used: ReadonlySet<string>;
}): readonly PageCandidate[] {
  const canonical = (page: PageCandidate): string => canonicalPageUrl(page.url) ?? page.url;
  const taken = new Set(input.held.map(canonical));
  const old: PageCandidate[] = [...input.held];
  for (const page of [...input.origin, ...input.found.filter((found) => input.used.has(canonical(found)))]) {
    if (taken.has(canonical(page))) continue;
    taken.add(canonical(page));
    old.push(page);
  }
  const fresh = input.found
    .filter(
      (page) => !input.used.has(canonical(page)) && !input.held.some((held) => canonical(held) === canonical(page)),
    )
    .map((page): PageCandidate => ({ ...page, fresh: true, jobs: 0 }));
  if (fresh.length === 0) return old;
  const listed = fresh.slice(0, MAX_CANDIDATE_PAGES);
  const mostUsed = old
    .map((page, at) => ({ page, at }))
    .sort((a, b) => (b.page.jobs ?? 0) - (a.page.jobs ?? 0) || a.at - b.at)
    .slice(0, MAX_CANDIDATE_PAGES - listed.length)
    .map((entry) => entry.page);
  return [...listed, ...mostUsed];
}
