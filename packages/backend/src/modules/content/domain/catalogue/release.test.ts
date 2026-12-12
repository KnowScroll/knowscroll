import { describe, expect, it } from 'vitest';
import { canonicalSha256 } from '@knowscroll/scroll-model';
import { SYSTEM_CLOSENESS, type SystemCloseness } from '../library/closeness.js';
import type { HazeFamilyName, LibrarySystem } from '../library/plan.js';
import { RELEASE_1_COUNTS, RELEASE_1_PLAN } from './release-1.fixture.js';
import { changesToMatch } from './diff.js';
import { assignedHaze, nodesOfPlan, type NodeDraft } from './plan-import.js';
import { planRelease, type RefusalCode, type ReleaseChange, type ReleasePlan } from './release.js';
import { seedRelease } from './seed.js';
import { makeSnapshot } from './snapshot.js';
import type { ReleaseRows } from './types.js';

const seedRows = seedRelease(RELEASE_1_PLAN, canonicalSha256).rows;
const plan = (changes: readonly ReleaseChange[], base: ReleaseRows = seedRows): ReleasePlan =>
  planRelease(base, changes, canonicalSha256);
const add = (draft: NodeDraft): ReleaseChange => ({ kind: 'add', draft });

const draft = (
  id: string,
  kind: NodeDraft['kind'],
  parentId: string | null,
  overrides: Partial<NodeDraft> = {},
): NodeDraft => ({
  id,
  kind,
  parentId,
  label: id.slice(id.lastIndexOf('.') + 1).replace(/^./u, (c) => c.toUpperCase()),
  meaning: `An authored meaning for ${id} that is long enough.`,
  sceneFamily: kind === 'system' ? 'ridged.v1' : null,
  haze: kind === 'system' ? 'pink' : null,
  question: null,
  sameMeaningAs: [],
  ...overrides,
});
const topicWithFacets = (id: string, system: string, facets: readonly string[] = ['one', 'two']): NodeDraft[] => [
  draft(id, 'topic', system, { label: 'Volcanoes' }),
  ...facets.map((facet, at) => draft(`${id}.${facet}`, 'facet', id, { label: `Angle ${String(at + 1)}` })),
];

function refusedWith(result: ReleasePlan): readonly RefusalCode[] {
  if (result.kind !== 'refused') throw new Error(`expected a refusal, got ${result.kind}`);
  return result.refusals.map((refusal) => refusal.code);
}

describe('admission is decided by code', () => {
  it('admits a topic with its facets under a system, as the next release', () => {
    const result = plan(topicWithFacets('earth.volcanoes', 'earth').map(add));
    expect(result).toMatchObject({
      kind: 'release',
      releaseId: 2,
      summary: { addedTopics: 1, addedFacets: 2, addedSystems: 0 },
    });
  });

  it('refuses a topic whose parent does not exist, is not a system or is retired', () => {
    expect(refusedWith(plan(topicWithFacets('nowhere.volcanoes', 'nowhere').map(add)))).toContain('parent_missing');
    expect(refusedWith(plan(topicWithFacets('earth.tides.volcanoes', 'earth.tides').map(add)))).toContain(
      'parent_kind',
    );
    const retired = plan([{ kind: 'retire', nodeId: 'earth' }]);
    if (retired.kind !== 'release') throw new Error('expected a release');
    expect(refusedWith(plan(topicWithFacets('earth.volcanoes', 'earth').map(add), retired.rows))).toContain(
      'parent_retired',
    );
  });

  it('refuses an id that is not under its parent, is not a slug or is already taken', () => {
    expect(refusedWith(plan(topicWithFacets('space.volcanoes', 'earth').map(add)))).toContain('id_not_under_parent');
    expect(refusedWith(plan(topicWithFacets('earth.Big_Volcano', 'earth').map(add)))).toContain('id_shape');
    expect(refusedWith(plan(topicWithFacets('earth.seasons', 'earth').map(add)))).toContain('id_taken');
  });

  it('refuses a second sibling whose normalised id or label is the same', () => {
    const lookalike = topicWithFacets('earth.sea-sons', 'earth');
    expect(refusedWith(plan(lookalike.map(add)))).toContain('id_duplicate');
    const sameLabel = [
      draft('earth.quakes', 'topic', 'earth', { label: 'SEASONS' }),
      ...topicWithFacets('earth.quakes', 'earth').slice(1),
    ];
    expect(refusedWith(plan(sameLabel.map(add)))).toContain('label_duplicate');
    // Two new siblings in one batch are compared with each other too.
    const twins = [...topicWithFacets('earth.ash', 'earth'), ...topicWithFacets('earth.a-sh', 'earth')];
    expect(refusedWith(plan(twins.map(add)))).toContain('id_duplicate');
  });

  it('compares a new system or topic with every system or topic of the catalogue, not only its siblings (#674)', () => {
    // A topic of another system whose normalised id or label is that of a topic that exists elsewhere.
    expect(refusedWith(plan(topicWithFacets('space.sea-sons', 'space').map(add)))).toContain('id_duplicate');
    const sameLabel = [
      draft('space.quakes', 'topic', 'space', { label: 'Seasons' }),
      ...topicWithFacets('space.quakes', 'space').slice(1),
    ];
    expect(refusedWith(plan(sameLabel.map(add)))).toContain('label_duplicate');
    // Likewise for systems.
    expect(refusedWith(plan([add(draft('e-arth', 'system', null))]))).toContain('id_duplicate');
    expect(refusedWith(plan([add(draft('terra', 'system', null, { label: 'EARTH' }))]))).toContain('label_duplicate');
    // Two new topics of different systems in one batch are compared with each other too.
    const twins = [...topicWithFacets('earth.ash', 'earth'), ...topicWithFacets('space.a-sh', 'space')];
    expect(refusedWith(plan(twins.map(add)))).toContain('id_duplicate');
  });

  it('lets facets repeat their labels across topics, as the seeded catalogue does with “Limits”', () => {
    const facets = [
      draft('space.quasars', 'topic', 'space', { label: 'Quasars' }),
      draft('space.quasars.limits', 'facet', 'space.quasars', { label: 'Limits' }),
      draft('space.quasars.light', 'facet', 'space.quasars', { label: 'Light' }),
    ];
    expect(plan(facets.map(add)).kind).toBe('release');
  });

  it('frees the names of a retired topic for a topic of another system, and keeps its id taken', () => {
    const retired = plan([{ kind: 'retire', nodeId: 'earth.seasons' }]);
    if (retired.kind !== 'release') throw new Error('expected a release');
    expect(plan(topicWithFacets('space.sea-sons', 'space').map(add), retired.rows).kind).toBe('release');
    expect(refusedWith(plan(topicWithFacets('earth.seasons', 'earth').map(add), retired.rows))).toContain('id_taken');
  });

  it('refuses a meaning that is too short, too long or carries an address or markup', () => {
    const [topic, ...facets] = topicWithFacets('earth.volcanoes', 'earth');
    const attempt = (meaning: string) => refusedWith(plan([add({ ...topic!, meaning }), ...facets.map(add)]));
    expect(attempt('Too short')).toContain('meaning_length');
    expect(attempt('x'.repeat(301))).toContain('meaning_length');
    expect(attempt('See https://example.com for the whole story of it.')).toContain('meaning_text');
    expect(attempt('A meaning with <b>markup</b> in the middle of it.')).toContain('meaning_text');
    expect(refusedWith(plan([add({ ...topic!, label: 'Bad <label>' }), ...facets.map(add)]))).toContain('label_shape');
    expect(refusedWith(plan([add({ ...topic!, label: 'x' }), ...facets.map(add)]))).toContain('label_shape');
  });

  it('needs at least two facets for a topic, and no more than sixteen', () => {
    expect(refusedWith(plan(topicWithFacets('earth.volcanoes', 'earth', ['one']).map(add)))).toContain(
      'topic_facet_count',
    );
    expect(refusedWith(plan(topicWithFacets('earth.volcanoes', 'earth', []).map(add)))).toContain('topic_facet_count');
    const many = Array.from({ length: 17 }, (_, at) => `angle-${String(at)}`);
    expect(refusedWith(plan(topicWithFacets('earth.volcanoes', 'earth', many).map(add)))).toContain(
      'topic_facet_count',
    );
    expect(plan(topicWithFacets('earth.volcanoes', 'earth', ['one', 'two']).map(add)).kind).toBe('release');
  });

  it('refuses the whole release when any one change is refused: nothing is half admitted', () => {
    const good = topicWithFacets('earth.volcanoes', 'earth').map(add);
    const bad = topicWithFacets('earth.seasons', 'earth').map(add);
    expect(plan([...good, ...bad]).kind).toBe('refused');
  });

  it('refuses a facet under a system and a system under a topic', () => {
    expect(refusedWith(plan([add(draft('earth.loose', 'facet', 'earth'))]))).toContain('parent_kind');
    expect(refusedWith(plan([add(draft('earth.tides.sub', 'system', 'earth.tides'))]))).toContain('parent_kind');
    expect(refusedWith(plan([add(draft('earthy', 'topic', null))]))).toContain('parent_kind');
  });

  it('assigns a new topic no visibility: it waits for released supply', () => {
    const result = plan(topicWithFacets('earth.volcanoes', 'earth').map(add));
    if (result.kind !== 'release') throw new Error('expected a release');
    expect(result.newNodes.find((node) => node.nodeId === 'earth.volcanoes')?.visibleIn).toBeNull();
    expect(result.newRevisions.find((revision) => revision.nodeId === 'earth.volcanoes')).toMatchObject({
      planetUnits: 3,
      planetFacets: 2,
    });
    expect(makeSnapshot(result.rows, canonicalSha256).concept('earth.volcanoes')?.servable).toBe(false);
  });
});

describe('revisions, visibility and retirement', () => {
  const coasts = nodesOfPlan(RELEASE_1_PLAN).find((node) => node.id === 'earth.tides.coasts')!;

  it('makes a no-change release nowhere: the same plan twice is one release', () => {
    expect(plan([]).kind).toBe('unchanged');
    expect(plan([{ kind: 'revise', draft: coasts }]).kind).toBe('unchanged');
  });

  it('declares a wording the same meaning only of the wording it replaces', () => {
    const reworded = {
      ...coasts,
      meaning: 'A reworded meaning for the coasts facet of tides.',
      sameMeaningAs: ['Something nobody wrote.'],
    };
    expect(refusedWith(plan([{ kind: 'revise', draft: reworded }]))).toContain('same_meaning_unknown');
    const fine = { ...reworded, sameMeaningAs: [coasts.meaning] };
    const result = plan([{ kind: 'revise', draft: fine }]);
    expect(result).toMatchObject({ kind: 'release', summary: { revised: 1, rewordedOnly: 1 } });
    if (result.kind !== 'release') return;
    expect(result.newRevisions[0]!.compatibleWith).toHaveLength(1);
    const semantic = plan([{ kind: 'revise', draft: { ...reworded, sameMeaningAs: [] } }]);
    if (semantic.kind !== 'release') throw new Error('expected a release');
    expect(semantic.newRevisions[0]!.compatibleWith).toEqual([]);
    expect(semantic.summary.rewordedOnly).toBe(0);
  });

  it('never changes a node’s identity, place, silhouette or haze', () => {
    const system = nodesOfPlan(RELEASE_1_PLAN).find((node) => node.id === 'earth')!;
    expect(refusedWith(plan([{ kind: 'revise', draft: { ...system, haze: 'pink' } }]))).toContain('look_changed');
    expect(refusedWith(plan([{ kind: 'revise', draft: { ...system, sceneFamily: 'ridged.v1' } }]))).toContain(
      'look_changed',
    );
    expect(refusedWith(plan([{ kind: 'revise', draft: { ...coasts, parentId: 'earth.seasons' } }]))).toContain(
      'identity_changed',
    );
    expect(refusedWith(plan([{ kind: 'revise', draft: { ...coasts, kind: 'topic' } }]))).toContain('identity_changed');
    expect(
      refusedWith(plan([{ kind: 'revise', draft: { ...coasts, id: 'earth.tides.nope', meaning: 'x'.repeat(40) } }])),
    ).toContain('node_missing');
  });

  describe('a system’s galaxy override (D-492)', () => {
    const earth = nodesOfPlan(RELEASE_1_PLAN).find((node) => node.id === 'earth')!;
    const galaxyOf = (rows: ReleaseRows, id: string) => makeSnapshot(rows, canonicalSha256).concept(id)?.galaxyPlanets;

    it('starts with none, which leaves the number to the rule', () => {
      expect(galaxyOf(seedRows, 'earth')).toBeNull();
      expect(galaxyOf(seedRows, 'earth.seasons')).toBeNull();
    });

    it('sets one in a release, and sets it to never', () => {
      const set = plan([{ kind: 'revise', draft: { ...earth, galaxyPlanets: 2 } }]);
      if (set.kind !== 'release') throw new Error('expected a release');
      expect(set.summary.revised).toBe(1);
      expect(galaxyOf(set.rows, 'earth')).toBe(2);
      const never = plan([{ kind: 'revise', draft: { ...earth, galaxyPlanets: 0 } }], set.rows);
      if (never.kind !== 'release') throw new Error('expected a release');
      expect(galaxyOf(never.rows, 'earth')).toBe(0);
      // Release 1 still reads the same: an earlier release never changes.
      expect(galaxyOf(set.rows, 'earth')).toBe(2);
    });

    it('can be cleared back to the rule, and is not a change when it stays the same', () => {
      const set = plan([{ kind: 'revise', draft: { ...earth, galaxyPlanets: 4 } }]);
      if (set.kind !== 'release') throw new Error('expected a release');
      expect(plan([{ kind: 'revise', draft: { ...earth, galaxyPlanets: 4 } }], set.rows).kind).toBe('unchanged');
      const cleared = plan([{ kind: 'revise', draft: { ...earth, galaxyPlanets: null } }], set.rows);
      if (cleared.kind !== 'release') throw new Error('expected a release');
      expect(galaxyOf(cleared.rows, 'earth')).toBeNull();
    });

    it('is kept when a later revision names none, so rewording a subject never resets it', () => {
      const set = plan([{ kind: 'revise', draft: { ...earth, galaxyPlanets: 3 } }]);
      if (set.kind !== 'release') throw new Error('expected a release');
      const reworded = plan(
        [{ kind: 'revise', draft: { ...earth, meaning: 'A reworded meaning for the whole of earth.' } }],
        set.rows,
      );
      if (reworded.kind !== 'release') throw new Error('expected a release');
      expect(galaxyOf(reworded.rows, 'earth')).toBe(3);
    });

    it('can be set when a system is added, and is outside the digest', () => {
      const added = plan([
        add(draft('volcanology', 'system', null, { galaxyPlanets: 5, haze: 'amber', sceneFamily: 'ridged.v1' })),
      ]);
      if (added.kind !== 'release') throw new Error('expected a release');
      expect(galaxyOf(added.rows, 'volcanology')).toBe(5);
      const without = plan([add(draft('volcanology', 'system', null, { haze: 'amber', sceneFamily: 'ridged.v1' }))]);
      if (without.kind !== 'release') throw new Error('expected a release');
      expect(added.digest).toBe(without.digest);
    });

    it('is refused on a topic or a facet, and when it is not a whole number from 0 to 12', () => {
      const topic = nodesOfPlan(RELEASE_1_PLAN).find((node) => node.id === 'earth.seasons')!;
      expect(refusedWith(plan([{ kind: 'revise', draft: { ...topic, galaxyPlanets: 3 } }]))).toContain(
        'galaxy_planets',
      );
      expect(refusedWith(plan([{ kind: 'revise', draft: { ...coasts, galaxyPlanets: 3 } }]))).toContain(
        'galaxy_planets',
      );
      for (const value of [13, -1, 2.5, Number.NaN])
        expect(refusedWith(plan([{ kind: 'revise', draft: { ...earth, galaxyPlanets: value } }]))).toContain(
          'galaxy_planets',
        );
      expect(
        refusedWith(
          plan(
            topicWithFacets('earth.volcanoes', 'earth', ['one', 'two']).map((node) =>
              add({ ...node, galaxyPlanets: 2 }),
            ),
          ),
        ),
      ).toContain('galaxy_planets');
    });
  });

  it('shows a topic once, only a topic and never a retired one', () => {
    const added = plan(topicWithFacets('earth.volcanoes', 'earth').map(add));
    if (added.kind !== 'release') throw new Error('expected a release');
    const shown = plan([{ kind: 'show', nodeId: 'earth.volcanoes' }], added.rows);
    expect(shown).toMatchObject({ kind: 'release', releaseId: 3, summary: { shown: 1 } });
    if (shown.kind !== 'release') return;
    expect(refusedWith(plan([{ kind: 'show', nodeId: 'earth.volcanoes' }], shown.rows))).toContain('already_servable');
    expect(refusedWith(plan([{ kind: 'show', nodeId: 'earth' }], added.rows))).toContain('not_a_topic');
    expect(refusedWith(plan([{ kind: 'show', nodeId: 'earth.ghost' }], added.rows))).toContain('node_missing');
    expect(refusedWith(plan([{ kind: 'show', nodeId: 'earth.seasons' }]))).toContain('already_servable');
  });

  it('retires a node with what is under it, and refuses every merge: readers cannot be redirected yet', () => {
    const retired = plan([{ kind: 'retire', nodeId: 'earth.tides' }]);
    expect(retired).toMatchObject({ kind: 'release', summary: { retired: 4 } });
    // Even a well-formed merge (a topic into another topic of the same kind) is refused, and nothing is retired by it.
    for (const mergedInto of ['earth.seasons', 'earth', 'earth.tides'])
      expect(refusedWith(plan([{ kind: 'retire', nodeId: 'earth.tides', mergedInto }]))).toEqual(['merge_unsupported']);
  });

  it('never retires a facet alone: a stored place or certificate may name it', () => {
    expect(refusedWith(plan([{ kind: 'retire', nodeId: 'earth.tides.coasts' }]))).toContain('facet_retire');
  });

  it('changes the digest with every release, and leaves the seeded one alone', () => {
    const added = plan(topicWithFacets('earth.volcanoes', 'earth').map(add));
    if (added.kind !== 'release') throw new Error('expected a release');
    expect(added.digest).not.toBe(seedRows.digest);
    expect(makeSnapshot(seedRows, canonicalSha256).digest).toBe(seedRows.digest);
    const shown = plan([{ kind: 'show', nodeId: 'earth.volcanoes' }], added.rows);
    if (shown.kind !== 'release') throw new Error('expected a release');
    expect(shown.digest).not.toBe(added.digest);
  });
});

describe('importing the library plan', () => {
  const snapshot = makeSnapshot(seedRows, canonicalSha256);

  it('finds nothing to do when the catalogue already is the plan', () => {
    expect(changesToMatch(snapshot, nodesOfPlan(RELEASE_1_PLAN))).toEqual({ changes: [], missingFromPlan: [] });
  });

  it('adds a topic the plan gained, with its place after what exists, and nothing else', () => {
    const grown: LibrarySystem[] = RELEASE_1_PLAN.map((system) =>
      system.id === 'earth'
        ? {
            ...system,
            topics: [
              ...system.topics,
              {
                id: 'earth.volcanoes',
                meaning: 'How volcanoes build and reshape land.',
                facets: [
                  { id: 'earth.volcanoes.magma', meaning: 'Magma rises through the crust and erupts.' },
                  { id: 'earth.volcanoes.plates', meaning: 'Plate boundaries decide where volcanoes form.' },
                ],
              },
            ],
          }
        : system,
    );
    const { changes } = changesToMatch(snapshot, nodesOfPlan(grown));
    expect(changes.map((change) => (change.kind === 'add' ? change.draft.id : 'other'))).toEqual([
      'earth.volcanoes',
      'earth.volcanoes.magma',
      'earth.volcanoes.plates',
    ]);
    const result = plan(changes);
    if (result.kind !== 'release') throw new Error('expected a release');
    expect(result.newNodes.map((node) => node.seq)).toEqual([77, 78, 79]);
    // Importing it again, from the release it made, is nothing to do.
    expect(changesToMatch(makeSnapshot(result.rows, canonicalSha256), nodesOfPlan(grown)).changes).toEqual([]);
  });

  it('reports a node the plan no longer names and does not retire it', () => {
    const smaller: LibrarySystem[] = RELEASE_1_PLAN.map((system) =>
      system.id === 'history' ? { ...system, topics: [] } : system,
    );
    const { changes, missingFromPlan } = changesToMatch(snapshot, nodesOfPlan(smaller));
    expect(changes).toEqual([]);
    expect(missingFromPlan).toContain('history.industrial-revolution');
  });

  it('turns an edited meaning into a revision, and a declared rewording into one that keeps certificates', () => {
    const edited = (sameMeaningAs: boolean): LibrarySystem[] =>
      RELEASE_1_PLAN.map((system) => ({
        ...system,
        topics: system.topics.map((topic) =>
          topic.id === 'earth.tides'
            ? {
                ...topic,
                meaning: 'Ocean tides rise and fall under gravity and local conditions.',
                ...(sameMeaningAs ? { sameMeaningAs: [topic.meaning] } : {}),
              }
            : topic,
        ),
      }));
    const reworded = changesToMatch(snapshot, nodesOfPlan(edited(true)));
    expect(reworded.changes.map((change) => change.kind)).toEqual(['revise']);
    expect(plan(reworded.changes)).toMatchObject({ kind: 'release', summary: { rewordedOnly: 1 } });
    expect(plan(changesToMatch(snapshot, nodesOfPlan(edited(false))).changes)).toMatchObject({
      kind: 'release',
      summary: { revised: 1, rewordedOnly: 0 },
    });
  });
});

describe('the look of a new system', () => {
  it('is assigned from its id when the plan names none: stable, and repeats are allowed past six systems', () => {
    expect(assignedHaze('geology')).toBe(assignedHaze('geology'));
    const hazes = new Set<HazeFamilyName>(Array.from({ length: 40 }, (_, at) => assignedHaze(`system-${String(at)}`)));
    expect(hazes.size).toBeGreaterThan(1);
    expect(hazes.size).toBeLessThanOrEqual(6);
    const bare: LibrarySystem = {
      id: 'geology',
      meaning: 'The solid Earth and how it changes over deep time.',
      topics: [],
    };
    const [system] = nodesOfPlan([bare]);
    expect(system).toMatchObject({ haze: assignedHaze('geology'), kind: 'system' });
    expect(system!.sceneFamily).not.toBeNull();
  });
});

describe('a catalogue of ten thousand topics', () => {
  it('is planned, read and listed without any step reading the whole catalogue to find a few nodes (a quadratic step would not finish)', () => {
    const topics = 10_000;
    const drafts: NodeDraft[] = [];
    for (let n = 0; n < topics; n += 1) {
      const id = `earth.topic-${String(n)}`;
      drafts.push(
        draft(id, 'topic', 'earth', {
          label: `Topic number ${String(n)}`,
          meaning: `A meaning for topic number ${String(n)}, long enough to pass.`,
        }),
        draft(`${id}.one`, 'facet', id, { label: 'One' }),
        draft(`${id}.two`, 'facet', id, { label: 'Two' }),
        draft(`${id}.three`, 'facet', id, { label: 'Three' }),
      );
    }
    // The limit of one release is twenty thousand changes: ten thousand topics with their facets are two releases.
    const first = plan(drafts.slice(0, 20_000).map(add));
    if (first.kind !== 'release') throw new Error(`expected a release, got ${first.kind}`);
    const second = plan(drafts.slice(20_000).map(add), first.rows);
    if (second.kind !== 'release') throw new Error(`expected a release, got ${second.kind}`);
    const snapshot = makeSnapshot(second.rows, canonicalSha256);
    expect(snapshot.allTopics()).toHaveLength(RELEASE_1_COUNTS.topics + topics);
    expect(snapshot.slice(['earth.topic-9999', 'earth.topic-5', 'earth']).map((entry) => entry.id)).toEqual([
      'earth',
      'earth.topic-5',
      'earth.topic-9999',
    ]);
    expect(snapshot.concept('earth.topic-77')?.facets).toHaveLength(3);
  }, 60_000);
});

describe('a star added by the plan import brings its closeness scores (#871)', () => {
  const star = draft('aviation', 'system', null, { label: 'Aviation' });
  // 'aviation' sorts before every star of release 1, so it is the first of each pair.
  const sixPairs = (score: number): SystemCloseness[] =>
    RELEASE_1_PLAN.map((system) => ({ a: 'aviation', b: system.id, score }));
  const withScores = (authored: readonly SystemCloseness[], changes: readonly ReleaseChange[] = [add(star)]) =>
    planRelease(seedRows, changes, canonicalSha256, { closeness: authored });

  it('stores a pair for every other star, in the release that adds it, and leaves the digest as the nodes alone make it', () => {
    const result = withScores([...SYSTEM_CLOSENESS, ...sixPairs(0.3)]);
    if (result.kind !== 'release') throw new Error(`expected a release, got ${result.kind}`);
    expect(result.newCloseness).toHaveLength(RELEASE_1_COUNTS.systems);
    expect(result.newCloseness.every((pair) => pair.introducedIn === 2 && pair.systemA < pair.systemB)).toBe(true);
    expect(result.rows.closeness).toHaveLength(15 + RELEASE_1_COUNTS.systems);
    const after = makeSnapshot(result.rows, canonicalSha256);
    expect(after.closeness('earth', 'aviation')).toBe(0.3);
    expect(after.closeness('earth', 'space')).toBe(0.6);
    // The digest is made of the nodes alone: the same release planned without scores has the same one.
    const unscored = plan([add(star)]);
    if (unscored.kind !== 'release') throw new Error(`expected a release, got ${unscored.kind}`);
    expect(result.digest).toBe(unscored.digest);
  });

  it('refuses a new star with a missing pair, and writes nothing', () => {
    const missing = [...SYSTEM_CLOSENESS, ...sixPairs(0.3).slice(1)];
    const result = withScores(missing);
    expect(refusedWith(result)).toEqual(['closeness_missing']);
    expect(result).toMatchObject({ refusals: [{ nodeId: 'aviation' }] });
  });

  it('refuses a score that differs from the one stored for a pair, as a changed haze is refused', () => {
    const changed = SYSTEM_CLOSENESS.map((pair) =>
      pair.a === 'earth' && pair.b === 'space' ? { ...pair, score: 0.61 } : pair,
    );
    expect(refusedWith(withScores([...changed, ...sixPairs(0.3)]))).toEqual(['closeness_changed']);
    expect(refusedWith(withScores(changed, []))).toEqual(['closeness_changed']);
  });

  it('refuses a score the table would not take', () => {
    expect(refusedWith(withScores([...SYSTEM_CLOSENESS, ...sixPairs(1.5)]))).toContain('closeness_score');
  });

  it('adds no pair when the release adds no star, or when no scores were given (a topic growing, a visibility step)', () => {
    const topic = withScores(SYSTEM_CLOSENESS, topicWithFacets('earth.volcanoes', 'earth').map(add));
    expect(topic).toMatchObject({ kind: 'release', newCloseness: [] });
    const unscored = plan([add(star)]);
    expect(unscored).toMatchObject({ kind: 'release', newCloseness: [] });
  });
});

describe('a node’s question (#976, D-490)', () => {
  const question = 'Why do the tides rise and fall?';

  it('is stored with a new system or topic and read back on its concept', () => {
    const [topic, ...facets] = topicWithFacets('earth.volcanoes', 'earth');
    const result = plan([add({ ...topic!, question }), ...facets.map(add)]);
    if (result.kind !== 'release') throw new Error(`expected a release, got ${result.kind}`);
    expect(result.newRevisions.find((revision) => revision.nodeId === 'earth.volcanoes')?.question).toBe(question);
    expect(
      result.newRevisions.filter((revision) => revision.nodeId !== 'earth.volcanoes').map((r) => r.question),
    ).toEqual([null, null]);
    expect(makeSnapshot(result.rows, canonicalSha256).concept('earth.volcanoes')?.question).toBe(question);
  });

  it('is refused on a facet and when it is not one short question', () => {
    const [topic, facet, other] = topicWithFacets('earth.volcanoes', 'earth');
    expect(refusedWith(plan([add(topic!), add({ ...facet!, question }), add(other!)]))).toContain('question_on_facet');
    for (const bad of [
      'No question mark here',
      'Why so?',
      'One? Two?',
      `${'a'.repeat(120)}?`,
      'See <b>this</b> now?',
    ]) {
      expect(refusedWith(plan([add({ ...topic!, question: bad }), ...[facet!, other!].map(add)])), bad).toContain(
        'question_shape',
      );
    }
  });

  it('is a new revision when it is the only thing that changes, and it is outside the digest', () => {
    const tides = nodesOfPlan(RELEASE_1_PLAN).find((node) => node.id === 'earth.tides')!;
    const result = plan([{ kind: 'revise', draft: { ...tides, question } }]);
    if (result.kind !== 'release') throw new Error(`expected a release, got ${result.kind}`);
    expect(result.summary).toMatchObject({ revised: 1, rewordedOnly: 0 });
    expect(result.newRevisions[0]).toMatchObject({ nodeId: 'earth.tides', revision: 2, question });
    expect(result.digest).toBe(seedRows.digest);
    // The same question again is not a change.
    expect(plan([{ kind: 'revise', draft: { ...tides, question } }], result.rows).kind).toBe('unchanged');
  });

  it('is brought by a library plan that names one, and kept when the plan names none', () => {
    const withQuestion: LibrarySystem[] = RELEASE_1_PLAN.map((system) =>
      system.id === 'earth'
        ? {
            ...system,
            question: 'What makes a planet a home?',
            topics: system.topics.map((topic) => (topic.id === 'earth.tides' ? { ...topic, question } : topic)),
          }
        : system,
    );
    const snapshot = makeSnapshot(seedRows, canonicalSha256);
    const difference = changesToMatch(snapshot, nodesOfPlan(withQuestion));
    expect(difference.changes.map((change) => (change.kind === 'revise' ? change.draft.id : ''))).toEqual([
      'earth',
      'earth.tides',
    ]);
    const released = plan(difference.changes);
    if (released.kind !== 'release') throw new Error(`expected a release, got ${released.kind}`);
    const stored = makeSnapshot(released.rows, canonicalSha256);
    expect(stored.concept('earth.tides')?.question).toBe(question);
    // Running the import again makes nothing, and the plan that names none later does not take the question away.
    expect(changesToMatch(stored, nodesOfPlan(withQuestion)).changes).toEqual([]);
    expect(changesToMatch(stored, nodesOfPlan(RELEASE_1_PLAN)).changes).toEqual([]);
    // A label or meaning change in a plan that names no question carries the stored question into its revision.
    const reworded = RELEASE_1_PLAN.map((system) => ({
      ...system,
      topics: system.topics.map((topic) =>
        topic.id === 'earth.tides' ? { ...topic, meaning: 'Tides are the daily rise and fall of the sea.' } : topic,
      ),
    }));
    const [change] = changesToMatch(stored, nodesOfPlan(reworded)).changes;
    expect(change).toMatchObject({ kind: 'revise', draft: { id: 'earth.tides', question } });
  });
});
