import { describe, expect, it } from 'vitest';
import { planSnapshot } from '../../content/public.js';
import { requiredChanges } from '../domain/formation.js';
import {
  semanticKey,
  type Candidate,
  type FormationFacts,
  type GeographyProposal,
  type Support,
} from '../domain/policy.js';
import type { GeographyContext } from './ports.js';
import { cartographerRole, cartographyContextItems, geographyContextHashes } from './role.js';

/** The catalogue of the library plan (release 1): the fixture these rules are exercised on. */
const CONCEPTS = planSnapshot().all();

/** Authored supports over the real concept catalogue; none of this is a person's reading. */
const catalogue = CONCEPTS.map((topic) => ({
  id: topic.id,
  parent: topic.parent,
  facets: topic.facets.map((facet) => facet.id),
}));
const candidates: Candidate[] = CONCEPTS.flatMap((topic, index): Candidate[] => {
  const slot = (kind: Candidate['kind'], conceptId: string, parentKey: string, n: number): Candidate => ({
    key: semanticKey(kind, conceptId),
    id: `10000000-0000-4000-8000-${String(index * 100 + n).padStart(12, '0')}`,
    kind,
    conceptId,
    parentKey,
    truthStatus: 'factual',
    labels: [conceptId],
  });
  if (topic.parent === null)
    return [slot('system', topic.id, 'universe', 0), slot('star', topic.id, semanticKey('system', topic.id), 1)];
  return [
    slot('planet', topic.id, semanticKey('system', topic.parent), 0),
    ...topic.facets.map((facet, n) => slot('region', facet.id, semanticKey('planet', topic.id), n + 1)),
  ];
});

const support = (topicId: string, facetId: string, unit: string): Support => ({
  ref: `support:${topicId}:${facetId}:${unit}`.padEnd(72, 'x'),
  topicId,
  facetId,
  explanationUnitId: unit,
  truthStatus: 'factual',
  activatedAt: '2026-10-19T00:00:00.000Z',
});

function contextOf(supports: Support[], objects: FormationFacts['objects'] = []): GeographyContext {
  const facts: FormationFacts = {
    catalogue,
    supports,
    candidates,
    objects,
    routes: [],
    evaluatedAt: '2026-10-20T00:00:00.000Z',
    completeness: 'not_asserted',
  };
  // Only the fields the role reads; the rest of a frozen context is the store's business.
  return {
    version: 'cartographer-context.v1',
    pcRevision: 1,
    base: { revision: 0 },
    facts,
  } as unknown as GeographyContext;
}

/** `perFacet` distinct units on each of the first two facets of one planet in each of the first `systems` systems. */
function heavyReader(systems: number, perFacet: number): Support[] {
  const planets = CONCEPTS.filter((topic) => topic.parent !== null);
  const roots = [...new Set(planets.map((topic) => topic.parent!))].slice(0, systems);
  return roots.flatMap((root) => {
    const planet = planets.find((topic) => topic.parent === root)!;
    return planet.facets
      .slice(0, 2)
      .flatMap((facet, facetIndex) =>
        Array.from({ length: perFacet }, (_, n) => support(planet.id, facet.id, `${planet.id}:${facetIndex}:${n}`)),
      );
  });
}

const dueItems = (context: GeographyContext) => cartographyContextItems(context).filter((item) => item.kind === 'due');

describe('what the Cartographer is asked', () => {
  const planet = CONCEPTS.find((topic) => topic.parent !== null)!;
  const twoUnits = contextOf([
    support(planet.id, planet.facets[0]!.id, 'unit-a'),
    support(planet.id, planet.facets[1]!.id, 'unit-b'),
  ]);

  it('names the version it must return, because a model that is not told leaves it out', () => {
    const { instructions, version } = cartographerRole(twoUnits);
    expect(instructions).toContain('{"version":"cartographer-proposal.v1","operations":[');
    expect(instructions).toContain('"version" is required and must be exactly cartographer-proposal.v1');
    // Version 3 (#871) also asks for names of groups of stars; version 4 (D-476) no longer lets the model choose a label.
    expect(version).toBe('cartographer4');
  });

  it('tells the model a place is only ever called by its name, and refuses a label that is not that name', () => {
    const { instructions } = cartographerRole(twoUnits);
    expect(instructions).toContain('never choose or change a label');
    expect(instructions).not.toMatch(/another entry of that candidate/);
    const role = cartographerRole(twoUnits);
    const due = requiredChanges(twoUnits.facts).operations.find((operation) => operation.kind === 'create_system')!;
    const meaning = { ...due, label: 'The planet we live on.' };
    const result = role.outputSchema.safeParse({ version: 'cartographer-proposal.v1', operations: [meaning] });
    expect(result.success).toBe(false);
  });

  it('asks a context with no groups to name exactly what it asked before, and lists groups last when there are some', () => {
    const before = cartographyContextItems(twoUnits);
    expect(before.some((item) => item.kind === 'groups')).toBe(false);
    const naming = {
      groups: [
        {
          key: 'cluster:earth',
          level: 'cluster' as const,
          stars: ['earth', 'space'],
          starNames: ['Earth', 'Space'],
          planetNames: ['Seasons'],
          name: 'Earth',
        },
        {
          key: 'supercluster:earth',
          level: 'supercluster' as const,
          stars: ['earth'],
          starNames: ['Earth'],
          planetNames: [],
        },
      ],
    };
    const items = cartographyContextItems({ ...twoUnits, naming });
    expect(items.slice(0, before.length)).toEqual(before);
    const groups = items.slice(before.length);
    expect(groups.map((item) => item.kind)).toEqual(['groups']);
    // Names only: the model never sees which systems (catalogue ids) are inside, nor anything read.
    expect(JSON.parse(groups[0]!.text)).toEqual([
      {
        key: 'cluster:earth',
        level: 'cluster',
        name: 'Earth',
        planetNames: ['Seasons'],
        starNames: ['Earth', 'Space'],
      },
      { key: 'supercluster:earth', level: 'supercluster', planetNames: [], starNames: ['Earth'] },
    ]);
    const { instructions } = cartographerRole(twoUnits);
    expect(instructions).toContain('a top-level "groupNames" array beside "operations", never inside it');
    expect(instructions).toContain('Never say how much, how well or how long the person read');
  });

  it('asks the model only for what it adds, because code applies every due operation anyway', () => {
    const { instructions } = cartographerRole(twoUnits);
    expect(instructions).toContain('Code applies all of them whatever you return, so do not repeat them');
    expect(instructions).toContain('an empty operations array is a good answer');
    expect(instructions).not.toContain('Return every due operation');
  });

  it('hands over what the rules already entitle as ready operations, and nothing when nothing is due', () => {
    const due = dueItems(twoUnits).flatMap((item) => JSON.parse(item.text) as unknown[]);
    expect(due).toEqual(JSON.parse(JSON.stringify(requiredChanges(twoUnits.facts).operations)));
    expect(due.length).toBeGreaterThan(0);
    expect(dueItems(contextOf([support(planet.id, planet.facets[0]!.id, 'unit-a')]))).toEqual([]);
  });

  it('keeps every due item inside the context item size, however many places a heavy reader is owed', () => {
    const context = contextOf(heavyReader(4, 12));
    const items = dueItems(context);
    expect(items.length).toBeGreaterThan(1);
    for (const item of items) expect(item.text.length).toBeLessThanOrEqual(32768);
    expect(items.flatMap((item) => JSON.parse(item.text) as unknown[])).toHaveLength(
      requiredChanges(context.facts).operations.length,
    );
  });

  it('answers a broken proposal with the operation that broke it and a hint written for that rule', () => {
    const role = cartographerRole(twoUnits);
    const [system, star] = requiredChanges(twoUnits.facts).operations;
    const proposal = {
      version: 'cartographer-proposal.v1',
      operations: [system, { ...star!, supportRefs: [(star as { supportRefs: string[] }).supportRefs[0]!] }],
    } as GeographyProposal;
    const result = role.outputSchema.safeParse(proposal);
    expect(result.success).toBe(false);
    if (result.success) return;
    expect(result.error.issues).toHaveLength(1);
    const [issue] = result.error.issues;
    expect(issue?.path).toEqual(['operations', 1]);
    expect(issue?.code).toBe('custom');
    const code = (issue as { params?: { safeCode?: string } }).params?.safeCode;
    expect(code).toBe('formation_support');
    expect(role.safeCustomIssues?.[code!]).toContain('two distinct units');
  });

  describe('a route the model adds to a planet that is only due', () => {
    const [first, second] = CONCEPTS.filter((topic) => topic.parent === 'earth' && topic.facets.length >= 2);
    const supportsOf = (topic: NonNullable<typeof first>) =>
      topic.facets
        .slice(0, 2)
        .flatMap((facet, facetIndex) =>
          [0, 1].map((n) => support(topic.id, facet.id, `${topic.id}:${facetIndex}:${n}`)),
        );
    const firstSupports = supportsOf(first!);
    const secondSupports = supportsOf(second!);
    const keyOf = (kind: Candidate['kind'], conceptId: string) => semanticKey(kind, conceptId);
    // The system, its star and the first planet are formed; the second planet is due.
    const formed = [keyOf('system', 'earth'), keyOf('star', 'earth'), keyOf('planet', first!.id)].map((key) => {
      const candidate = candidates.find((c) => c.key === key)!;
      return {
        ...candidate,
        label: candidate.labels[0]!,
        objectRevision: 1,
        originTransitionId: 'earlier',
        activity: { availability: 'available' as const, state: 'active' as const },
      };
    });
    const context = contextOf([...firstSupports, ...secondSupports], formed);
    const route = (supportRefs: string[]): GeographyProposal => ({
      version: 'cartographer-proposal.v1',
      operations: [
        {
          kind: 'connect_route',
          fromKey: keyOf('planet', first!.id),
          toKey: keyOf('planet', second!.id),
          supportRefs,
        },
      ],
    });

    it('is accepted, because the model is judged with the due places in front of it', () => {
      const due = requiredChanges(context.facts).operations.map((operation) => operation.kind);
      expect(due).toContain('form_planet');
      const refs = [firstSupports[0]!.ref, secondSupports[0]!.ref];
      expect(cartographerRole(context).outputSchema.safeParse(route(refs)).success).toBe(true);
    });

    it("is still refused, at the model's own operation, when it is not supported at both ends", () => {
      const result = cartographerRole(context).outputSchema.safeParse(route([firstSupports[0]!.ref]));
      expect(result.success).toBe(false);
      if (result.success) return;
      const [issue] = result.error.issues;
      expect(issue?.path).toEqual(['operations', 0]);
      expect((issue as { params?: { safeCode?: string } }).params?.safeCode).toBe('support_authority');
    });
  });

  describe('the model packaging limit (#674)', () => {
    // 400 formed places do not fit the 64 context items of one model request.
    const crowded = contextOf(
      [support(planet.id, planet.facets[0]!.id, 'unit-a')],
      Array.from({ length: 400 }, (_, n) => ({
        ...candidates[n % candidates.length]!,
        key: `planet:filler-${n}:factual`,
        label: 'Filler',
        objectRevision: 1,
        originTransitionId: 'earlier',
        activity: { availability: 'available' as const, state: 'active' as const },
      })),
    );
    const hashOf = (value: unknown) => JSON.stringify(value);

    it('refuses to package a context that does not fit a request, which only a model call needs', () => {
      expect(() => cartographyContextItems(crowded)).toThrow('GEOGRAPHY_CONTEXT_LIMIT');
    });

    it('still hashes that context, so a run that asks no model is not blocked by the limit', () => {
      const hashes = geographyContextHashes(crowded, 'run-1', hashOf);
      expect(hashes.contextSha256).toBeTruthy();
      expect(hashes.modelContextSha256).toContain('geography:run-1');
    });

    it('hashes what the harness checks, with the role version inside the items, so a run claimed earlier retires', () => {
      const items = cartographyContextItems(twoUnits);
      const { modelContextSha256 } = geographyContextHashes(twoUnits, 'run-1', hashOf);
      // The harness refuses a run unless the recorded hash is the hash of exactly `{ bundleRef, items }`.
      expect(modelContextSha256).toBe(hashOf({ bundleRef: 'geography:run-1', items }));
      expect(JSON.parse(items[0]!.text)).toMatchObject({ role: 'cartographer4' });
      // What a run claimed under `cartographer2` recorded had no role in its policy item: it no longer matches.
      const before = items.map((item, index) =>
        index === 0 ? { ...item, text: JSON.stringify({ ...JSON.parse(item.text), role: undefined }) } : item,
      );
      expect(modelContextSha256).not.toBe(hashOf({ bundleRef: 'geography:run-1', items: before }));
    });
  });

  it('gives one repair to a group name code would refuse, or a key it did not ask about, and passes good names', () => {
    const naming = {
      groups: [
        { key: 'cluster:earth', level: 'cluster' as const, stars: ['earth'], starNames: ['Earth'], planetNames: [] },
        {
          key: 'supercluster:earth',
          level: 'supercluster' as const,
          stars: ['earth'],
          starNames: ['Earth'],
          planetNames: [],
        },
      ],
    };
    const schema = cartographerRole({ ...twoUnits, naming }).outputSchema;
    const answer = (groupNames: { key: string; name: string }[]) =>
      schema.safeParse({ version: 'cartographer-proposal.v1', operations: [], groupNames });
    const codeOf = (result: ReturnType<typeof answer>) =>
      result.success ? undefined : (result.error.issues[0] as { params?: { safeCode?: string } }).params?.safeCode;
    expect(
      answer([
        { key: 'cluster:earth', name: 'The living planet' },
        { key: 'supercluster:earth', name: 'The natural world' },
      ]).success,
    ).toBe(true);
    // A real model's answer during the build ran past the length: refused, so it gets its one repair.
    expect(codeOf(answer([{ key: 'cluster:earth', name: 'Machine intelligence and computing' }]))).toBe('group_name');
    expect(codeOf(answer([{ key: 'cluster:earth', name: 'Earth' }]))).toBe('group_name');
    expect(codeOf(answer([{ key: 'cluster:space', name: 'The night sky' }]))).toBe('group_key');
    expect(
      codeOf(
        answer([
          { key: 'cluster:earth', name: 'The living planet' },
          { key: 'cluster:earth', name: 'Another name' },
        ]),
      ),
    ).toBe('group_key');
  });

  it('gives every rule its own short plain hint', () => {
    const hints = Object.values(cartographerRole(twoUnits).safeCustomIssues ?? {});
    expect(new Set(hints).size).toBe(hints.length);
    for (const hint of hints) {
      expect(hint.length).toBeLessThanOrEqual(256);
      expect(hint).not.toMatch(/[\p{Cc}\p{Cf}]/u);
    }
  });
});
