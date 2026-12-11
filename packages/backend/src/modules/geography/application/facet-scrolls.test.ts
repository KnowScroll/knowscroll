import { describe, expect, it, vi } from 'vitest';
import { FACET_SCROLLS_LIMIT } from '@knowscroll/contracts';
import { fixtureSnapshot, staticCatalogue, type ReadReleasedFacetScrolls } from '../../content/public.js';
import type { PersonalAuthority, PersonalScopeTx } from '../../identity/public.js';
import type { TrustedCoverageRead } from '../../personal-context/public.js';
import type { Place } from '../domain/policy.js';
import { makeReadOwnFacetScrolls } from './facet-scrolls.js';
import type { FacetScrollsPorts } from './ports.js';

/** CI fixtures: an invented catalogue and places, and a library and a reader written for the test. Nothing is a person's reading. */
const SYSTEM = 'earth';
const TOPIC = 'earth.seasons';
const FACET = 'earth.seasons.axial-tilt';
const OTHER_FACET = 'earth.seasons.hemispheres';
const snapshot = fixtureSnapshot([
  { id: SYSTEM, parent: null },
  { id: TOPIC, parent: SYSTEM, facets: [FACET, OTHER_FACET] },
]);
const MEANING = snapshot.meaningSha256(TOPIC, FACET)!;
const id = (n: number) => `0199a000-0000-7000-8000-${n.toString(16).padStart(12, '0')}`;
const REGION_ID = id(1);
const PLANET_KEY = `planet:${TOPIC}:factual`;
const authority = { universeId: id(100), privacyEpoch: 1 } as unknown as PersonalAuthority;
const scope = {
  authority: { universeId: id(100), privacyEpoch: 1 },
  revisionAtEntry: 9,
} as unknown as PersonalScopeTx;

const place = (overrides: Partial<Place>): Place => ({
  id: REGION_ID,
  key: `region:${FACET}:factual`,
  kind: 'region',
  conceptId: FACET,
  parentKey: PLANET_KEY,
  truthStatus: 'factual',
  label: 'Axial tilt',
  labels: ['Axial tilt'],
  objectRevision: 1,
  originTransitionId: id(2),
  activity: { availability: 'available', state: 'active' },
  ...overrides,
});
const PLANET = place({
  id: id(3),
  key: PLANET_KEY,
  kind: 'planet',
  conceptId: TOPIC,
  parentKey: `system:${SYSTEM}:factual`,
});

interface World {
  /** The library's released Scrolls of the facet, by unit. */
  readonly library: readonly { unit: string; assetId: string; title: string }[];
  /** The units in the order first read, as the index holds them. */
  readonly firstReads: readonly string[];
  /** The units the trusted read proves. Defaults to every unit in `firstReads`. */
  readonly proved?: readonly string[];
  readonly regions?: readonly Place[];
  readonly planets?: readonly Place[];
  readonly trusted?: 'not_observed' | 'authority_changed' | 'limit';
  readonly ownerActive?: boolean;
  readonly entered?: boolean;
}

function wired(world: World) {
  const readFacetScrolls = vi.fn<ReadReleasedFacetScrolls>((_scope, query) => {
    const wanted = new Set(query.readUnits);
    return Promise.resolve({
      read: query.readUnits.flatMap((unit) => {
        const scroll = world.library.find((s) => s.unit === unit);
        return scroll ? [{ explanationUnitId: unit, assetId: scroll.assetId, title: scroll.title }] : [];
      }),
      hasUnread: world.library.some((scroll) => !wanted.has(scroll.unit)),
    });
  });
  const readTrusted = vi.fn(
    (
      _scope: PersonalScopeTx,
      query: { probes: readonly { topicId: string; facetId: string; explanationUnitId: string }[] },
    ) => {
      if (world.trusted)
        return Promise.resolve({
          version: 'trusted-coverage-read.v1',
          completeness: 'not_asserted',
          supportedFormats: ['scroll', 'reel'],
          availability: 'unavailable',
          reason: world.trusted,
          supports: [],
          witnesses: [],
          certificates: [],
        } as TrustedCoverageRead<never>);
      const proved = new Set(world.proved ?? world.firstReads);
      return Promise.resolve({
        version: 'trusted-coverage-read.v1',
        completeness: 'not_asserted',
        supportedFormats: ['scroll', 'reel'],
        availability: 'available',
        reason: 'current',
        supports: query.probes
          .filter((probe) => proved.has(probe.explanationUnitId))
          .map((probe) => ({ ...probe, meaningSha256: MEANING, truthSha256: 't'.repeat(64), witnessExposureIds: [] })),
        witnesses: [],
        certificates: [],
      } as unknown as TrustedCoverageRead<never>);
    },
  );
  const readFirstReads = vi.fn<FacetScrollsPorts['readFirstReads']>(() =>
    Promise.resolve(world.firstReads.map((explanationUnitId) => ({ explanationUnitId, firstActivatedAt: null }))),
  );
  const store = {
    placesById: vi.fn((_scope: PersonalScopeTx, ids: readonly string[]) =>
      Promise.resolve((world.regions ?? [place({})]).filter((p) => ids.includes(p.id))),
    ),
    places: vi.fn((_scope: PersonalScopeTx, keys: readonly string[]) =>
      Promise.resolve(
        (world.planets ?? [PLANET])
          .filter((p) => keys.includes(p.key))
          .map((p) => ({ place: p, lastSupportAt: undefined })),
      ),
    ),
    state: vi.fn(() => Promise.resolve({ revision: 5, structureRevision: 4, activityRevision: 3 })),
  };
  const ports = {
    catalogue: staticCatalogue(snapshot),
    withScope: (_authority: PersonalAuthority, work: (s: PersonalScopeTx) => Promise<unknown>) =>
      world.entered === false
        ? Promise.resolve({ kind: 'refused' })
        : work(scope).then((value) => ({ kind: 'entered', value })),
    ownerActive: () => Promise.resolve(world.ownerActive ?? true),
    store,
    readTrusted,
    readFirstReads,
    readFacetScrolls,
  } as unknown as FacetScrollsPorts;
  return { read: makeReadOwnFacetScrolls(ports), readFacetScrolls, readTrusted, readFirstReads, store };
}
const ask = (read: ReturnType<typeof wired>['read'], regionId = REGION_ID) =>
  read(authority, { version: 'universe-facet-scrolls.v1', regionId });
const scroll = (n: number) => ({ unit: `unit-${String(n)}`, assetId: id(1000 + n), title: `Title ${String(n)}` });
const units = (n: number) => Array.from({ length: n }, (_, i) => `unit-${String(i + 1)}`);

describe('own facet Scrolls (#977)', () => {
  it('lists the Scrolls read in the order first read, and says there is more while another is released', async () => {
    const world = wired({ library: [scroll(1), scroll(2), scroll(3)], firstReads: ['unit-2', 'unit-1'] });
    expect(await ask(world.read)).toEqual({
      kind: 'read',
      facetScrolls: {
        version: 'universe-facet-scrolls.v1',
        universeId: id(100),
        privacyEpoch: 1,
        personalWatermark: 9,
        geography: { revision: 5, structureRevision: 4, activityRevision: 3 },
        regionId: REGION_ID,
        status: 'ready',
        scrolls: [
          { assetId: id(1002), title: 'Title 2' },
          { assetId: id(1001), title: 'Title 1' },
        ],
        more: true,
      },
    });
    expect(world.readFacetScrolls).toHaveBeenCalledWith(scope, {
      catalogue: snapshot,
      topicId: TOPIC,
      facetId: FACET,
      readUnits: ['unit-2', 'unit-1'],
    });
  });

  it('says there is no more once every released Scroll is read', async () => {
    const world = wired({ library: [scroll(1), scroll(2)], firstReads: ['unit-1', 'unit-2'] });
    expect(await ask(world.read)).toMatchObject({ kind: 'read', facetScrolls: { status: 'ready', more: false } });
  });

  it('answers an unread facet with nothing read and more, and asks the proof of nothing', async () => {
    const world = wired({ library: [scroll(1)], firstReads: [] });
    expect(await ask(world.read)).toMatchObject({
      kind: 'read',
      facetScrolls: { status: 'ready', scrolls: [], more: true },
    });
    expect(world.readTrusted).not.toHaveBeenCalled();
  });

  it('bounds the list at the first 24 read, and never raises more for the ones cut off', async () => {
    const all = Array.from({ length: FACET_SCROLLS_LIMIT + 6 }, (_, i) => scroll(i + 1));
    const world = wired({ library: all, firstReads: units(all.length) });
    const answer = await ask(world.read);
    if (answer.kind !== 'read' || answer.facetScrolls.status !== 'ready') throw new Error('CI read expected');
    expect(answer.facetScrolls.scrolls.map((s) => s.assetId)).toEqual(
      all.slice(0, FACET_SCROLLS_LIMIT).map((s) => s.assetId),
    );
    expect(answer.facetScrolls.more).toBe(false);
  });

  it('never names or counts an unread Scroll', async () => {
    const world = wired({ library: [scroll(1), scroll(2), scroll(3), scroll(4)], firstReads: ['unit-2'] });
    const answer = await ask(world.read);
    const text = JSON.stringify(answer);
    for (const unread of [1, 3, 4]) expect(text).not.toContain(`Title ${String(unread)}`);
    for (const unread of [1, 3, 4]) expect(text).not.toContain(id(1000 + unread));
    expect(text).not.toMatch(/unit-\d/);
    expect(answer).toMatchObject({ kind: 'read', facetScrolls: { more: true } });
  });

  it('trusts only what the trusted read proved: an index key without proof is neither listed nor asked of the library', async () => {
    const world = wired({
      library: [scroll(1), scroll(2)],
      firstReads: ['unit-1', 'unit-2'],
      proved: ['unit-2'],
    });
    await ask(world.read);
    expect(world.readFacetScrolls).toHaveBeenCalledWith(scope, expect.objectContaining({ readUnits: ['unit-2'] }));
  });

  it('treats a reading that observed nothing as nothing read', async () => {
    const world = wired({ library: [scroll(1)], firstReads: ['unit-1'], trusted: 'not_observed' });
    expect(await ask(world.read)).toMatchObject({
      kind: 'read',
      facetScrolls: { status: 'ready', scrolls: [], more: true },
    });
  });

  it('answers unavailable, never an empty facet, when the proof could not be made', async () => {
    for (const trusted of ['authority_changed', 'limit'] as const) {
      const world = wired({ library: [scroll(1)], firstReads: ['unit-1'], trusted });
      expect(await ask(world.read)).toMatchObject({
        kind: 'read',
        facetScrolls: { status: 'unavailable', reason: 'temporarily_unavailable' },
      });
      expect(world.readFacetScrolls).not.toHaveBeenCalled();
    }
  });

  it('refuses another person’s region, a place of another kind, a hypothetical region and an unknown id as one answer', async () => {
    const notFound = { kind: 'refused', reason: 'region_not_found' };
    const gone = wired({ library: [scroll(1)], firstReads: ['unit-1'], regions: [] });
    expect(await ask(gone.read)).toEqual(notFound);
    const planet = wired({ library: [scroll(1)], firstReads: ['unit-1'], regions: [PLANET] });
    expect(await ask(planet.read, PLANET.id)).toEqual(notFound);
    const hypothetical = wired({
      library: [scroll(1)],
      firstReads: ['unit-1'],
      regions: [place({ truthStatus: 'hypothetical' })],
    });
    expect(await ask(hypothetical.read)).toEqual(notFound);
    for (const refused of [gone, planet, hypothetical]) {
      expect(refused.readFirstReads).not.toHaveBeenCalled();
      expect(refused.readFacetScrolls).not.toHaveBeenCalled();
    }
  });

  it('refuses a region whose planet or facet the catalogue does not hold', async () => {
    const notFound = { kind: 'refused', reason: 'region_not_found' };
    const noPlanet = wired({ library: [], firstReads: [], planets: [] });
    expect(await ask(noPlanet.read)).toEqual(notFound);
    const unknownFacet = wired({ library: [], firstReads: [], regions: [place({ conceptId: 'earth.seasons.never' })] });
    expect(await ask(unknownFacet.read)).toEqual(notFound);
    const system = wired({
      library: [],
      firstReads: [],
      planets: [{ ...PLANET, conceptId: SYSTEM }],
    });
    expect(await ask(system.read)).toEqual(notFound);
  });

  it('refuses scope when the owner is not active or the scope cannot be entered, and reads nothing', async () => {
    const inactive = wired({ library: [scroll(1)], firstReads: ['unit-1'], ownerActive: false });
    expect(await ask(inactive.read)).toEqual({ kind: 'refused', reason: 'scope_refused' });
    expect(inactive.store.placesById).not.toHaveBeenCalled();
    const unentered = wired({ library: [scroll(1)], firstReads: ['unit-1'], entered: false });
    expect(await ask(unentered.read)).toEqual({ kind: 'refused', reason: 'scope_refused' });
  });

  it('refuses malformed input before entering any scope', async () => {
    const world = wired({ library: [], firstReads: [] });
    await expect(world.read(authority, { version: 'universe-facet-scrolls.v1', regionId: 'earth' })).rejects.toThrow();
    await expect(
      world.read(authority, { version: 'universe-facet-scrolls.v1', regionId: REGION_ID, accountId: id(9) } as never),
    ).rejects.toThrow();
    expect(world.store.placesById).not.toHaveBeenCalled();
  });
});
