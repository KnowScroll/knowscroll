import { describe, expect, it } from 'vitest';
import {
  MAX_CANDIDATE_PAGES,
  PAGE_SEARCH_POLICY,
  canonicalPageUrl,
  chooseCandidatePages,
  pagesToRead,
  planQueries,
  searchHostsOf,
  termOf,
  type PageCandidate,
} from './page-search.js';

const listed = new Set([
  'en.wikipedia.org',
  'developer.mozilla.org',
  'docs.python.org',
  'arxiv.org',
  'nodejs.org',
  'react.dev',
]);
const allowedHost = (host: string) => listed.has(host);
/** The research URL rule as the production code applies it: an address on the list, in the form it would be fetched, or nothing. */
const allow = (canonical: string): string | undefined => {
  const url = new URL(canonical);
  return url.protocol === 'https:' && !url.search && !url.port && listed.has(url.hostname) ? url.href : undefined;
};

describe('the hosts a run searches', () => {
  it('always starts with Wikipedia and then the hosts the topic uses, the most used first', () => {
    expect(
      searchHostsOf(
        { topic: ['developer.mozilla.org', 'docs.python.org', 'docs.python.org'], system: ['nodejs.org'] },
        allowedHost,
      ),
    ).toEqual(['en.wikipedia.org', 'docs.python.org', 'developer.mozilla.org']);
  });

  it('uses the topic hosts before the system hosts, once each, and at most three', () => {
    const hosts = searchHostsOf(
      { topic: ['en.wikipedia.org'], system: ['nodejs.org', 'react.dev', 'docs.python.org', 'nodejs.org'] },
      allowedHost,
    );
    expect(hosts).toEqual(['en.wikipedia.org', 'nodejs.org', 'docs.python.org']);
    expect(hosts.length).toBeLessThanOrEqual(PAGE_SEARCH_POLICY.hostsPerRun);
  });

  it('never searches a host the research list does not allow, and never arXiv', () => {
    expect(
      searchHostsOf({ topic: ['reddit.com', 'arxiv.org', 'example.com'], system: ['arxiv.org'] }, allowedHost),
    ).toEqual(['en.wikipedia.org']);
    expect(searchHostsOf({ topic: [], system: [] }, () => false)).toEqual([]);
  });
});

describe('the queries of a run', () => {
  const facets = [
    { id: 'ml.training', label: 'training', recipes: 2 },
    { id: 'ml.limits', label: 'what it cannot do', recipes: 0 },
    { id: 'ml.history', label: 'history', recipes: 0 },
  ];

  it('asks about the planet as a whole, then the facets with fewest recipes, one host after another', () => {
    const queries = planQueries({
      topicLabel: 'Machine learning',
      facets,
      hosts: ['en.wikipedia.org', 'developer.mozilla.org'],
    });
    expect(queries).toEqual([
      { host: 'en.wikipedia.org', query: 'site:en.wikipedia.org Machine learning' },
      { host: 'developer.mozilla.org', query: 'site:developer.mozilla.org Machine learning' },
      {
        host: 'en.wikipedia.org',
        facetId: 'ml.history',
        query: 'site:en.wikipedia.org Machine learning history',
      },
      {
        host: 'developer.mozilla.org',
        facetId: 'ml.history',
        query: 'site:developer.mozilla.org Machine learning history',
      },
    ]);
  });

  it('puts the facet the gap is about first', () => {
    const queries = planQueries({
      topicLabel: 'Machine learning',
      facets,
      targetFacetId: 'ml.training',
      hosts: ['en.wikipedia.org'],
    });
    expect(queries.map((query) => query.query)).toEqual([
      'site:en.wikipedia.org Machine learning training',
      'site:en.wikipedia.org Machine learning',
      'site:en.wikipedia.org Machine learning history',
    ]);
    expect(queries[0]?.facetId).toBe('ml.training');
  });

  it('is bounded, deterministic and empty without a host or a label', () => {
    const many = Array.from({ length: 12 }, (_, n) => ({
      id: `f${String(n)}`,
      label: `facet ${String(n)}`,
      recipes: n,
    }));
    const input = { topicLabel: 'Tides', facets: many, hosts: ['en.wikipedia.org', 'nodejs.org', 'react.dev'] };
    const queries = planQueries(input);
    expect(queries).toHaveLength(PAGE_SEARCH_POLICY.queriesPerRun);
    expect(planQueries(input)).toEqual(queries);
    expect(planQueries({ ...input, hosts: [] })).toEqual([]);
    expect(planQueries({ ...input, topicLabel: '***' })).toEqual([]);
  });

  it('takes no search syntax from a label: quotes, operators and punctuation become spaces', () => {
    expect(termOf('Greenhouse "effect" OR site:evil.example -(x)')).toBe('Greenhouse effect site evil example x');
    expect(termOf('  Why   the sky\nis blue?  ')).toBe('Why the sky is blue');
    const queries = planQueries({
      topicLabel: 'Heat: "trapped" [maybe]',
      facets: [],
      hosts: ['en.wikipedia.org'],
    });
    expect(queries[0]?.query).toBe('site:en.wikipedia.org Heat trapped maybe');
    expect(termOf('x'.repeat(200)).length).toBeLessThanOrEqual(PAGE_SEARCH_POLICY.termChars);
  });
});

describe('the pages of a result list that may be read', () => {
  it('keeps only addresses the research rule accepts, drops what is off the list, and says why', () => {
    const { urls, dropped } = pagesToRead(
      [
        { link: 'https://en.wikipedia.org/wiki/Tide' },
        { link: 'https://www.reddit.com/r/science/comments/abc' },
        { link: 'https://example.com/tides' },
        { link: 'http://en.wikipedia.org/wiki/Tidal_power' },
        { link: 'https://en.wikipedia.org/wiki/Tidal_force?action=raw' },
        { link: 'not a url' },
        { link: 'https://en.wikipedia.org/wiki/Tide#History' },
        { link: 'https://en.wikipedia.org/wiki/Tide/' },
        { link: 'https://developer.mozilla.org/en-US/docs/Web/API/Fetch_API' },
      ],
      allow,
      new Set(),
    );
    expect(urls).toEqual([
      'https://en.wikipedia.org/wiki/Tide',
      'https://developer.mozilla.org/en-US/docs/Web/API/Fetch_API',
    ]);
    expect(dropped).toEqual({ off_list: 5, too_long: 0, not_an_article: 0, known: 0, duplicate: 2 });
  });

  it('drops a result whose address shows it is no article, a page the planet knows, and an address the table cannot hold', () => {
    const { urls, dropped } = pagesToRead(
      [
        { link: 'https://en.wikipedia.org/wiki/Category:Tides' },
        { link: 'https://en.wikipedia.org/wiki/List_of_tides' },
        { link: 'https://en.wikipedia.org/wiki/Tide_(disambiguation)' },
        { link: 'https://en.wikipedia.org/wiki/Tidal_power' },
        { link: `https://en.wikipedia.org/wiki/${'x'.repeat(320)}` },
        { link: 'https://en.wikipedia.org/wiki/Tidal_locking' },
      ],
      allow,
      new Set(['https://en.wikipedia.org/wiki/Tidal_power']),
    );
    expect(urls).toEqual(['https://en.wikipedia.org/wiki/Tidal_locking']);
    expect(dropped).toEqual({ off_list: 0, too_long: 1, not_an_article: 3, known: 1, duplicate: 0 });
  });

  it('does not offer a page twice in one run', () => {
    const first = pagesToRead([{ link: 'https://en.wikipedia.org/wiki/Tide' }], allow, new Set());
    const second = pagesToRead(
      [{ link: 'https://en.wikipedia.org/wiki/Tide' }, { link: 'https://en.wikipedia.org/wiki/Moon' }],
      allow,
      new Set(),
      new Set(first.urls),
    );
    expect(second.urls).toEqual(['https://en.wikipedia.org/wiki/Moon']);
    expect(second.dropped.duplicate).toBe(1);
  });

  it('canonicalises an address: no fragment, no trailing slash, the root kept', () => {
    expect(canonicalPageUrl('https://en.wikipedia.org/wiki/Tide/#x')).toBe('https://en.wikipedia.org/wiki/Tide');
    expect(canonicalPageUrl('https://react.dev/')).toBe('https://react.dev/');
    expect(canonicalPageUrl('nope')).toBeUndefined();
  });
});

describe('the pages a recipe proposal may rest on', () => {
  const page = (name: string, extra: Partial<PageCandidate> = {}): PageCandidate => ({
    url: `https://en.wikipedia.org/wiki/${name}`,
    title: name,
    passages: 12,
    excerpt: `${name} opening`,
    ...extra,
  });

  it('is exactly the held pages then the origin pages when search found nothing', () => {
    const held = [page('A', { jobs: 2 }), page('B', { jobs: 1 })];
    const origin = [page('B'), page('C')];
    expect(chooseCandidatePages({ held, origin, found: [], used: new Set() })).toEqual([held[0], held[1], origin[1]]);
    const many = Array.from({ length: 12 }, (_, n) => page(`P${String(n)}`));
    expect(chooseCandidatePages({ held: many, origin: [], found: [], used: new Set() })).toHaveLength(12);
  });

  it('puts fresh pages first, newest first, marked as not yet used', () => {
    const held = [page('A', { jobs: 3 }), page('B', { jobs: 1 })];
    const found = [page('New2'), page('New1')];
    const chosen = chooseCandidatePages({ held, origin: [], found, used: new Set([held[0]!.url, held[1]!.url]) });
    expect(chosen.map((entry) => entry.title)).toEqual(['New2', 'New1', 'A', 'B']);
    expect(chosen.filter((entry) => entry.fresh === true).map((entry) => entry.title)).toEqual(['New2', 'New1']);
    expect(chosen.find((entry) => entry.title === 'A')?.fresh).toBeUndefined();
  });

  it('does not call a page fresh once a recipe names it or a job held it', () => {
    const held = [page('Held', { jobs: 1 })];
    const found = [page('Held'), page('Named'), page('Free')];
    const chosen = chooseCandidatePages({
      held,
      origin: [],
      found,
      used: new Set([page('Named').url]),
    });
    expect(chosen.filter((entry) => entry.fresh === true).map((entry) => entry.title)).toEqual(['Free']);
    expect(chosen.map((entry) => entry.title).sort()).toEqual(['Free', 'Held', 'Named']);
    expect(chosen.filter((entry) => entry.title === 'Held')).toHaveLength(1);
  });

  it('keeps at most eight: the fresh ones first, then the most used old ones', () => {
    const held = [
      page('Rare', { jobs: 1 }),
      page('Common', { jobs: 5 }),
      page('Middle', { jobs: 3 }),
      page('Once', { jobs: 1 }),
    ];
    const found = Array.from({ length: 6 }, (_, n) => page(`Fresh${String(n)}`));
    const chosen = chooseCandidatePages({ held, origin: [], found, used: new Set(held.map((entry) => entry.url)) });
    expect(chosen).toHaveLength(MAX_CANDIDATE_PAGES);
    expect(chosen.slice(0, 6).every((entry) => entry.fresh === true)).toBe(true);
    expect(chosen.slice(6).map((entry) => entry.title)).toEqual(['Common', 'Middle']);
  });

  it('lists only fresh pages when there are eight or more of them', () => {
    const found = Array.from({ length: 11 }, (_, n) => page(`Fresh${String(n)}`));
    const chosen = chooseCandidatePages({
      held: [page('Old', { jobs: 9 })],
      origin: [],
      found,
      used: new Set([page('Old').url]),
    });
    expect(chosen).toHaveLength(MAX_CANDIDATE_PAGES);
    expect(chosen.every((entry) => entry.fresh === true)).toBe(true);
    expect(chosen[0]?.title).toBe('Fresh0');
  });
});
