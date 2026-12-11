import { describe, expect, it } from 'vitest';
import {
  galaxyNumberFor,
  galaxyViolations,
  groupViolations,
  settledOutcomeViolations,
  thrownBy,
  type Violation,
} from '../invariants.js';
import {
  NO_GALAXIES,
  NO_GROUPS,
  type FormationPoint,
  type GalaxiesSnapshot,
  type GalaxyView,
  type GroupView,
  type GroupsSnapshot,
  type PlaceView,
} from '../model.js';
import type { PersonaResult } from '../run.js';
import { KNOWN_FAILURES, explainedBy, explains, type KnownFailure } from '../known-failures.js';

const violation = (overrides: Partial<Violation> & { detail?: Record<string, unknown> }): Violation => ({
  invariant: 'I1',
  code: 'met_offered_while_unseen_left',
  persona: 'cold-start-explorer',
  message: 'a repeat',
  detail: {},
  ...overrides,
});

/**
 * How known failures absorb violations: only for the invariant, the persona and the reason they state. A defect cannot hide
 * behind an entry that is wider than its stated reason. It needs no database.
 */
describe('known failure rules', () => {
  it('absorbs no I1 repeat: composer policy v2 fixed the soft penalty, so a repeat is a new defect whatever its cause', () => {
    for (const cause of [
      'soft_penalty',
      'exploration_draw',
      'format_sticky',
      'retrieval',
      'other_exclusion',
      'unknown',
    ])
      expect(explainedBy(violation({ detail: { cause } })), cause).toBeUndefined();
  });

  it('does not explain a violation of another invariant, code or persona than the entry names', () => {
    const entry: KnownFailure = {
      id: 'test/entry',
      invariant: 'I2',
      slice: '0.0',
      personas: ['a-reader'],
      reason: 'for a test',
      matches: (candidate) => candidate.code === 'system_not_formed',
    };
    const base = { invariant: 'I2' as const, code: 'system_not_formed', detail: {} };
    expect(explains(entry, violation({ ...base, persona: 'a-reader' }))).toBe(true);
    expect(explains(entry, violation({ ...base, persona: 'another-reader' }))).toBe(false);
    expect(explains(entry, violation({ ...base, persona: 'a-reader', invariant: 'I3' }))).toBe(false);
    expect(explains(entry, violation({ ...base, persona: 'a-reader', code: 'planet_not_formed' }))).toBe(false);
  });

  it('reads what a queue threw from every persona, not only from the one whose run was held', () => {
    // A drain is global, so in a side-by-side pair the other person's drain may be the one that ran, and recorded, the throw.
    const result = (errors: Record<string, string[]>) => ({ run: { drains: { errors } } }) as unknown as PersonaResult;
    const results = [
      result({}),
      result({ 'planner.run': ['one', 'two'] }),
      result({ 'planner.run': ['two', 'three'] }),
    ];
    expect(thrownBy(results, 'planner.run')).toEqual(['one', 'two', 'three']);
    expect(thrownBy(results, 'geography.cartograph')).toEqual([]);
  });

  it('explains no Reel-only system failure: a Reel counts toward formation now (D-421), so one is a new defect', () => {
    const notFormed = (referencesUnderSystem: number, supportsUnderSystem: number, onlyWithReels: boolean) =>
      violation({
        invariant: 'I2',
        code: 'system_not_formed',
        detail: { onlyWithReels, referencesUnderSystem, supportsUnderSystem },
      });
    for (const onlyWithReels of [true, false])
      for (const [references, supports] of [
        [0, 0],
        [1, 0],
        [0, 1],
      ] as const)
        expect(explainedBy(notFormed(references, supports, onlyWithReels))).toBeUndefined();
  });

  it('judges what Geography settles against what the person held when the step began', () => {
    const point = (
      encounter: number,
      trustedSupports: number,
      references: number,
      insufficientOutcomes: Record<string, number>,
    ): FormationPoint => ({
      encounter,
      systems: 0,
      planets: 0,
      regions: 0,
      trustedSupports,
      references,
      insufficientOutcomes,
      groups: NO_GROUPS,
      galaxies: NO_GALAXIES,
    });
    const codes = (points: FormationPoint[]) => settledOutcomeViolations('a-reader', points).map((entry) => entry.code);
    // Healthy: nothing due, and no support yet while there are no references (also in the step the first one arrives).
    expect(
      codes([point(1, 0, 0, { no_support_yet: 1 }), point(2, 1, 1, { no_support_yet: 2, no_changes: 1 })]),
    ).toEqual([]);
    expect(codes([point(1, 1, 1, { no_changes: 1 }), point(2, 1, 1, { no_changes: 2, disabled: 1 })])).toEqual([]);
    // no_support_yet once references existed, and any outcome that says the supports could not be used.
    expect(codes([point(1, 1, 1, {}), point(2, 1, 1, { no_support_yet: 1 })])).toEqual([
      'no_support_yet_with_references',
    ]);
    for (const outcome of [
      'no_trusted_support',
      'coverage_limit',
      'coverage_authority_changed',
      'structure_limit',
      'context_too_large',
      'context_limit',
      'context_unreadable',
    ])
      expect(codes([point(1, 1, 1, {}), point(2, 1, 1, { [outcome]: 1 })]), outcome).toEqual([
        'insufficient_with_supports',
      ]);
    // The same outcomes are not blamed on someone who held no support when the step began.
    expect(codes([point(1, 0, 0, {}), point(2, 1, 1, { no_trusted_support: 1 })])).toEqual([]);
  });

  it("judges a person's groups over consecutive points (I6)", () => {
    const cluster = (id: string, superclusterId: string, name: string, stars: number): GroupView => ({
      id,
      level: 'cluster',
      superclusterId,
      name,
      stars,
    });
    const supercluster = (id: string, name: string, stars: number): GroupView => ({
      id,
      level: 'supercluster',
      name,
      stars,
    });
    const point = (encounter: number, systems: number, groups: Partial<GroupsSnapshot>): FormationPoint => ({
      encounter,
      systems,
      planets: 0,
      regions: 0,
      trustedSupports: 0,
      references: 0,
      insufficientOutcomes: {},
      groups: { ...NO_GROUPS, ...groups },
      galaxies: NO_GALAXIES,
    });
    const codes = (points: FormationPoint[]) => groupViolations('a-reader', points).map((entry) => entry.code);
    const one = point(1, 1, {
      stars: [{ systemId: 's1', clusterId: 'c1' }],
      groups: [supercluster('u1', 'Fixture Super A One', 1), cluster('c1', 'u1', 'Fixture Cluster A One', 1)],
    });
    // A star that joins a cluster renames it; nothing else changes.
    const two = point(2, 2, {
      stars: [
        { systemId: 's1', clusterId: 'c1' },
        { systemId: 's2', clusterId: 'c1' },
      ],
      groups: [supercluster('u1', 'Fixture Super A Two', 2), cluster('c1', 'u1', 'Fixture Cluster A Two', 2)],
    });
    expect(codes([point(1, 0, {}), one, two])).toEqual([]);
    // A system with no cluster once the drain settled.
    expect(codes([point(1, 2, one.groups)])).toEqual(['star_not_grouped']);
    // A star in another cluster, a cluster in another supercluster.
    const moved = point(2, 1, {
      stars: [{ systemId: 's1', clusterId: 'c2' }],
      groups: [
        supercluster('u1', 'Fixture Super A One', 1),
        supercluster('u2', 'Fixture Super B One', 0),
        cluster('c1', 'u2', 'Fixture Cluster A One', 1),
        cluster('c2', 'u1', 'Fixture Cluster B One', 0),
      ],
    });
    expect(codes([one, moved]).sort()).toEqual(['cluster_moved', 'star_moved']);
    // A name that changes with no star more.
    const renamed = point(2, 1, {
      stars: one.groups.stars,
      groups: [supercluster('u1', 'Fixture Super A One', 1), cluster('c1', 'u1', 'Fixture Cluster Other', 1)],
    });
    expect(codes([one, renamed])).toEqual(['renamed_without_gain']);
    // The visit copy holding a group's name.
    const leaked = point(1, 1, {
      ...one.groups,
      visitLeaks: [{ kind: 'name', value: 'Fixture Cluster A One', table: 'visit_systems' }],
    });
    expect(codes([leaked])).toEqual(['groups_in_visit']);
  });

  it("judges a person's galaxies over consecutive points (I7)", () => {
    const place = (
      id: string,
      kind: string,
      conceptId: string,
      parentKey = 'universe',
      label = id,
      extra = '',
    ): PlaceView => ({
      id,
      key: `${kind}:${conceptId}:factual`,
      kind,
      conceptId,
      parentKey,
      truthStatus: 'factual',
      originTransitionId: 't1',
      label,
      subject: conceptId.split('.')[0]!,
      payload: `{"id":"${id}"${extra}}`,
    });
    const learning = place('s-ml', 'system', 'machine-learning');
    const earth = place('s-earth', 'system', 'earth');
    const planet = (id: string, topic: string, system: typeof learning) =>
      place(id, 'planet', `machine-learning.${topic}`, system.key, `Planet ${topic}`);
    const planets = ['a', 'b', 'c', 'd'].map((topic) => planet(`p-${topic}`, topic, learning));
    const galaxy = (overrides: Partial<GalaxyView> = {}): GalaxyView => ({
      systemId: 's-ml',
      formedAt: '2026-12-12T10:00:00.000Z',
      revision: 5,
      ruleVersion: 'galaxy-rule.v1',
      planetsRequired: 3,
      planetsAtFormation: 3,
      ...overrides,
    });
    const point = (
      encounter: number,
      snapshot: Partial<GalaxiesSnapshot>,
      stars: GroupsSnapshot['stars'] = [],
    ): FormationPoint => ({
      encounter,
      systems: 0,
      planets: 0,
      regions: 0,
      trustedSupports: 0,
      references: 0,
      insufficientOutcomes: {},
      groups: { ...NO_GROUPS, stars },
      galaxies: { ...NO_GALAXIES, geographyRevision: 5, ...snapshot },
    });
    const codes = (points: FormationPoint[]) =>
      galaxyViolations('a-reader', points)
        .map((entry) => entry.code)
        .sort();
    const stars = [
      { systemId: 's-ml', clusterId: 'c1' },
      { systemId: 's-earth', clusterId: 'c2' },
    ];
    const before = point(1, { places: [learning, earth, ...planets.slice(0, 2)] }, stars);
    const promoted = point(2, { places: [learning, earth, ...planets.slice(0, 3)], galaxies: [galaxy()] }, stars);

    // The rule, stated again for the lab: Machine learning has four topics, so 3; Earth has three, so never.
    expect(galaxyNumberFor('machine-learning')).toBe(3);
    expect(galaxyNumberFor('earth')).toBeNull();

    // Healthy: written at the third planet; a later planet leaves it alone.
    expect(codes([before, promoted])).toEqual([]);
    expect(
      codes([before, promoted, point(3, { places: [learning, earth, ...planets], galaxies: [galaxy()] }, stars)]),
    ).toEqual([]);

    // (a) removed, and changed in any column.
    expect(codes([promoted, point(3, { places: promoted.galaxies.places }, stars)])).toEqual(['galaxy_removed']);
    expect(
      codes([
        promoted,
        point(3, { places: promoted.galaxies.places, galaxies: [galaxy({ planetsAtFormation: 4 })] }, stars),
      ]),
    ).toEqual(['galaxy_changed']);

    // (b) a place gone or changed, a star moved, once a galaxy exists.
    expect(
      codes([
        before,
        point(2, { places: [learning, earth, planets[0]!], galaxies: [galaxy({ planetsAtFormation: 3 })] }, stars),
      ]),
    ).toContain('place_removed_with_galaxy');
    const renamed = place('s-earth', 'system', 'earth', 'universe', 'Earth', ',"x":1');
    expect(
      codes([
        before,
        point(
          2,
          { places: [learning, { ...earth, kind: 'star' }, ...planets.slice(0, 3)], galaxies: [galaxy()] },
          stars,
        ),
      ]),
    ).toContain('place_changed_with_galaxy');
    expect(
      codes([before, point(2, { ...promoted.galaxies }, [{ systemId: 's-ml', clusterId: 'c9' }, stars[1]!])]),
    ).toEqual(['star_moved_with_galaxy']);

    // (c) a place outside the subject that became a galaxy differs, and a star outside it moves.
    expect(
      codes([before, point(2, { ...promoted.galaxies, places: [learning, renamed, ...planets.slice(0, 3)] }, stars)]),
    ).toEqual(['outside_place_moved']);
    expect(
      codes([before, point(2, { ...promoted.galaxies }, [stars[0]!, { systemId: 's-earth', clusterId: 'c9' }])]),
    ).toEqual(['outside_star_moved', 'star_moved_with_galaxy']);

    // (e) too few planets, a subject whose rule says never, a number that is not the rule's, a count that is not the person's.
    expect(
      codes([
        before,
        point(2, { places: promoted.galaxies.places, galaxies: [galaxy({ planetsAtFormation: 2 })] }, stars),
      ]),
    ).toEqual(['galaxy_below_number']);
    expect(
      codes([
        before,
        point(
          2,
          { places: promoted.galaxies.places, galaxies: [galaxy({ planetsRequired: 2, planetsAtFormation: 2 })] },
          stars,
        ),
      ]),
    ).toEqual(['galaxy_number_not_the_rule']);
    expect(codes([before, point(2, { places: [...before.galaxies.places], galaxies: [galaxy()] }, stars)])).toEqual([
      'galaxy_before_planets',
    ]);
    expect(
      codes([
        before,
        point(2, { places: promoted.galaxies.places, galaxies: [galaxy({ systemId: 's-earth' })] }, stars),
      ]),
    ).toContain('galaxy_for_never_subject');

    // (d) the visit copy: a planet it holds that the person does not, a lost identity at the promotion.
    const shared = (planetIds: string[], publicId = 'pub-ml') => ({
      drawnFrom: 5,
      systems: [
        {
          systemId: 's-ml',
          publicSystemId: publicId,
          label: 's-ml',
          planets: planetIds.map((id) => ({
            planetId: id,
            publicPlanetId: `pub-${id}`,
            label: planets.find((p) => p.id === id)!.label,
          })),
        },
      ],
    });
    const kept = point(1, { places: [learning, earth, ...planets.slice(0, 2)], visit: shared(['p-a', 'p-b']) }, stars);
    expect(codes([kept, point(2, { ...promoted.galaxies, visit: shared(['p-a', 'p-b', 'p-c']) }, stars)])).toEqual([]);
    expect(codes([kept, point(2, { ...promoted.galaxies, visit: shared(['p-a', 'p-b']) }, stars)])).toEqual([
      'galaxy_in_visit',
    ]);
    expect(
      codes([kept, point(2, { ...promoted.galaxies, visit: shared(['p-a', 'p-b', 'p-c'], 'pub-other') }, stars)]),
    ).toEqual(['visit_copy_changed_at_promotion']);
    // A copy drawn from an older map is not judged against the places: it is stale, not wrong.
    expect(
      codes([
        kept,
        point(2, { ...promoted.galaxies, visit: { ...shared(['p-a', 'p-b', 'p-c']), drawnFrom: 4 } }, stars),
      ]),
    ).toEqual([]);
  });

  it('keeps every entry narrow: a world-level job failure is never explained', () => {
    for (const code of ['job_failed', 'job_dead_lettered', 'job_not_completed', 'job_handler_failed'])
      expect(explainedBy(violation({ invariant: 'I3', code, persona: 'world' })), code).toBeUndefined();
    expect(KNOWN_FAILURES.every((entry) => entry.reason.length > 40)).toBe(true);
  });
});
