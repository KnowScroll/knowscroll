import { describe, expect, it } from 'vitest';
import {
  UNSEEN_FIRST_MAX_UNITS,
  planSnapshot,
  type EncounterQuery,
  type EncounterSnapshot,
} from '../../content/public.js';
import type { ComposeEncounter, ReadInterestContext, ReadMetUnitIds } from './ports.js';
import { COMPOSER_POLICY_V1, COMPOSER_POLICY_V2, COMPOSER_POLICY_V3 } from '../domain/policy.js';
import {
  OTHER_FORMAT_RESERVE,
  VERTICAL_RETRIEVAL_LIMIT,
  readInterestLeads,
  readInterestRollups,
  readUnseenFirst,
  readVerticalCandidates,
  renderableFormats,
  systemIdsOf,
  wantsLanes,
  wantsUnseenFirst,
} from './vertical-candidates.js';

/** One release of the topic catalogue (the library plan's): the systems of the fixture topics. */
const catalogue = planSnapshot();
const systemOf = catalogue.systemOf;

function encounter(name: string, kind: 'reel' | 'scroll', topicId = 'earth.seasons'): EncounterSnapshot {
  return {
    assetId: name,
    assetRevision: 1,
    kind,
    explanationUnitId: `unit-${name}`,
    metadata: { kind, title: name, summary: '', language: 'en' },
    topics: [
      { topicId, role: 'primary', weight: 0.7 },
      { topicId: 'earth.tides', role: 'incidental', weight: 0.3 },
    ],
    facets: [],
    siblings: [],
    catalogWatermark: 'w',
    attributionVersion: 'v',
  };
}

/** A fake retrieval that holds `count` of each format and returns as many as the query asks for. */
function library(counts: { reel: number; scroll: number }) {
  const queries: EncounterQuery[] = [];
  const read = (_scope: unknown, query: EncounterQuery): Promise<readonly EncounterSnapshot[]> => {
    queries.push(query);
    const found = query.formats.flatMap((kind) =>
      Array.from({ length: counts[kind] }, (_, n) => encounter(`${kind}-${String(n)}`, kind)),
    );
    return Promise.resolve(found.slice(0, query.limit ?? 100));
  };
  return { read, queries };
}
const scope = {} as never;

describe('vertical retrieval', () => {
  it('asks for the source’s non-incidental topics, never text, and passes the decision seed to rotate each lane', async () => {
    const { read, queries } = library({ reel: 3, scroll: 3 });
    await readVerticalCandidates(read, scope, {
      source: encounter('source', 'scroll'),
      formats: ['reel', 'scroll'],
      capabilities: {},
      seed: 'decision-seed',
    });
    expect(queries).toHaveLength(1);
    expect(queries[0]).toMatchObject({ topicIds: ['earth.seasons'], rotation: 'decision-seed', limit: 100 });
    expect(queries[0]).not.toHaveProperty('text');
  });

  it('names no rotation when it has no seed, so a caller without one still reads the stable random order', async () => {
    const { read, queries } = library({ reel: 1, scroll: 1 });
    await readVerticalCandidates(read, scope, { formats: ['scroll'], capabilities: {} });
    expect(queries[0]).not.toHaveProperty('rotation');
    expect(queries[0]!.topicIds).toEqual([]);
  });

  it('always reads some of the other format beside a person’s own, even when theirs fills the cap', async () => {
    // A library with far more than 100 Reels: before, the Scrolls were never read, so format stickiness had nothing to
    // give way to when a Reel watcher had met every Reel in the 100.
    const { read, queries } = library({ reel: 500, scroll: 40 });
    const found = await readVerticalCandidates(read, scope, {
      formats: ['reel', 'scroll'],
      capabilities: {},
      stickyFormat: 'reel',
      seed: 's',
    });
    expect(queries.map((q) => [q.formats, q.limit])).toEqual([
      [['reel'], VERTICAL_RETRIEVAL_LIMIT - OTHER_FORMAT_RESERVE],
      [['scroll'], OTHER_FORMAT_RESERVE],
    ]);
    expect(found).toHaveLength(VERTICAL_RETRIEVAL_LIMIT);
    expect(found.filter((e) => e.kind === 'scroll')).toHaveLength(OTHER_FORMAT_RESERVE);
    // Both reads rotate from the same seed.
    expect(queries.every((q) => q.rotation === 's')).toBe(true);
  });

  it('gives the other format whatever the person’s own leaves of the cap', async () => {
    const { read } = library({ reel: 30, scroll: 500 });
    const found = await readVerticalCandidates(read, scope, {
      formats: ['reel', 'scroll'],
      capabilities: {},
      stickyFormat: 'reel',
    });
    expect(found.filter((e) => e.kind === 'reel')).toHaveLength(30);
    expect(found.filter((e) => e.kind === 'scroll')).toHaveLength(70);
  });

  it('reads nothing when the client can render no format', async () => {
    const { read, queries } = library({ reel: 5, scroll: 5 });
    expect(await readVerticalCandidates(read, scope, { formats: [], capabilities: {} })).toEqual([]);
    expect(queries).toEqual([]);
  });

  it('asks for the unseen first, and for the source’s own unit to be always read, only when it is given the met units', async () => {
    const { read, queries } = library({ reel: 3, scroll: 3 });
    const unseenFirst = { metUnitIds: ['unit-a', 'unit-b'] };
    await readVerticalCandidates(read, scope, {
      source: encounter('source', 'scroll'),
      formats: ['reel', 'scroll'],
      capabilities: {},
      stickyFormat: 'scroll',
      unseenFirst,
    });
    expect(queries).toHaveLength(2);
    for (const query of queries) expect(query).toMatchObject({ unseenFirst, alwaysUnits: ['unit-source'] });

    const plain = library({ reel: 3, scroll: 3 });
    await readVerticalCandidates(plain.read, scope, { formats: ['scroll'], capabilities: {} });
    expect(plain.queries[0]).not.toHaveProperty('unseenFirst');
    expect(plain.queries[0]).not.toHaveProperty('alwaysUnits');
  });

  it('with no source there is no unit to always read', async () => {
    const { read, queries } = library({ reel: 1, scroll: 1 });
    await readVerticalCandidates(read, scope, {
      formats: ['scroll'],
      capabilities: {},
      unseenFirst: { metUnitIds: [] },
    });
    expect(queries[0]).toMatchObject({ alwaysUnits: [] });
  });

  it('reads the met units through the port, newest first, bounded by the most Content accepts', async () => {
    const asked: { limit: number }[] = [];
    const port: ReadMetUnitIds = (_scope, query) => {
      asked.push(query);
      return Promise.resolve({ unitIds: ['unit-new', 'unit-old'], truncated: true });
    };
    expect(await readUnseenFirst(port, scope)).toEqual({ metUnitIds: ['unit-new', 'unit-old'] });
    expect(asked).toEqual([{ limit: UNSEEN_FIRST_MAX_UNITS }]);
  });

  it('only a policy that asks for it reads the unseen first: v2, not v0 or v1', () => {
    const under = (policy?: ComposeEncounter['policy']): ComposeEncounter =>
      Object.assign(() => ({}) as never, { policy });
    expect(wantsUnseenFirst(under(COMPOSER_POLICY_V2))).toBe(true);
    expect(wantsUnseenFirst(under(COMPOSER_POLICY_V1))).toBe(false);
    expect(wantsUnseenFirst(under(undefined))).toBe(false);
  });
});

describe('lane-reading retrieval (policy v3, D-420)', () => {
  const compose = (policy: typeof COMPOSER_POLICY_V3): ComposeEncounter =>
    Object.assign(() => undefined as never, { policy });
  const interestContext = (): ReadInterestContext & { readonly calls: unknown[] } => {
    const calls: unknown[] = [];
    return {
      calls,
      leads: (_scope, query) => {
        calls.push(['leads', query]);
        return Promise.resolve({
          topics: [
            { topicId: 'space.stars', activity: 2 },
            { topicId: 'earth.tides', activity: 1 },
          ],
          plannedUnitIds: ['unit-planned'],
        });
      },
      rollups: (_scope, query) => {
        calls.push(['rollups', query]);
        return Promise.resolve({ systems: [] });
      },
    };
  };

  it('asks for lanes only under a policy that reads them', () => {
    expect(wantsLanes(compose(COMPOSER_POLICY_V3))).toBe(true);
    expect(wantsLanes(compose(COMPOSER_POLICY_V2 as never))).toBe(false);
    expect(wantsLanes(compose(COMPOSER_POLICY_V1 as never))).toBe(false);
    expect(wantsLanes((() => undefined) as never)).toBe(false);
  });

  it('turns the person’s leads into the lanes Content reads: top interest topics strongest first, and planned units', async () => {
    const context = interestContext();
    const lanes = await readInterestLeads(context, scope, { evaluatedAt: 'T', topK: 32 }, catalogue);
    // The lanes carry the one catalogue release the decision reads, whose systems stratify retrieval.
    expect(lanes).toEqual({
      continueTopicIds: ['space.stars', 'earth.tides'],
      plannedUnitIds: ['unit-planned'],
      catalogue,
    });
    expect(context.calls).toEqual([['leads', { evaluatedAt: 'T', topK: 32 }]]);
  });

  it('hands the lanes to retrieval on every query, the person’s format and the other format alike', async () => {
    const { read, queries } = library({ reel: 30, scroll: 30 });
    const lanes = { continueTopicIds: ['space.stars'], plannedUnitIds: [], catalogue };
    await readVerticalCandidates(read, scope, {
      source: encounter('source', 'scroll'),
      formats: ['reel', 'scroll'],
      capabilities: {},
      stickyFormat: 'scroll',
      lanes,
    });
    expect(queries).toHaveLength(2);
    for (const query of queries) expect(query).toMatchObject({ lanes });
  });

  it('sends no lanes to a caller that asked for none, so v0 to v2 retrieve exactly as before', async () => {
    const { read, queries } = library({ reel: 3, scroll: 3 });
    await readVerticalCandidates(read, scope, { formats: ['reel', 'scroll'], capabilities: {}, seed: 's' });
    expect(queries[0]).not.toHaveProperty('lanes');
  });

  it('reads the roll-ups of the systems of the retrieved candidates, once each, and of the person', async () => {
    const context = interestContext();
    const candidates = [
      encounter('a', 'scroll', 'earth.tides'),
      encounter('b', 'scroll', 'earth.seasons'),
      encounter('c', 'scroll', 'space.stars'),
      encounter('d', 'scroll', 'topic.unknown'),
    ];
    expect(systemIdsOf(candidates, systemOf)).toEqual(['earth', 'space']);
    await readInterestRollups(context, scope, candidates, 'T', systemOf);
    expect(context.calls).toEqual([['rollups', { evaluatedAt: 'T', systemIds: ['earth', 'space'] }]]);
  });

  it('names a system for a non-incidental topic only: an incidental mention of a topic names none', () => {
    // `encounter()` gives each candidate an incidental earth.tides, which must not name the earth system.
    expect(systemIdsOf([encounter('x', 'scroll', 'space.stars')], systemOf)).toEqual(['space']);
    expect(systemIdsOf([], systemOf)).toEqual([]);
    expect(
      systemIdsOf([encounter('y', 'scroll', 'earth.tides'), encounter('z', 'scroll', 'space.stars')], systemOf, 1),
    ).toEqual(['earth']);
  });
});

describe('the formats a client declares it can render', () => {
  const declaring = (...documentSchemas: string[]) => ({ documentSchemas, catalogue: 1, blocks: {} });

  it('offers Scrolls to a client that declares scroll-document.v4, and Reels to one that declares the Reel player', () => {
    expect(renderableFormats(declaring('scroll-document.v4'))).toEqual(['scroll']);
    expect(renderableFormats(declaring('scroll-document.v1', 'scroll-document.v3'))).toEqual([]);
    expect(renderableFormats(declaring('reel-document.v1'))).toEqual(['reel']);
    expect(renderableFormats(declaring('reel-document.v1', 'scroll-document.v4'))).toEqual(['reel', 'scroll']);
  });

  it('offers no Scroll to a client that does not say from which catalogue it draws', () => {
    const { catalogue: _, ...silent } = declaring('reel-document.v1', 'scroll-document.v4');
    expect(renderableFormats(silent)).toEqual(['reel']);
  });

  it('offers nothing to a client that declares no document schema it knows, a cover alone included', () => {
    expect(renderableFormats(declaring())).toEqual([]);
    expect(renderableFormats(declaring('offer-cover.v3', 'scroll-document.v9'))).toEqual([]);
  });
});
