import type { RoomStation } from '@knowscroll/contracts';
import type { SceneDescriptor, SceneLook } from '@knowscroll/scene-core';
import { fixtureId, sceneFixture } from '../universe.fixture';
import { indexUniverse } from '../universe-layout';
import { layOutUniverse, looksById, shipPlanetOf, type UniverseSpaceInput } from './space-model';

/** Authored CI descriptors and looks only. */
function descriptor(
  n: number,
  kind: SceneDescriptor['kind'],
  parentId: string,
  x: number,
  y: number,
  extra: Partial<SceneDescriptor> = {},
): SceneDescriptor {
  const base = sceneFixture(5).descriptors[0]!;
  return {
    ...base,
    objectId: fixtureId(n),
    parentId,
    kind,
    label: `CI ${kind} ${n}`,
    anchor: { x, y, layer: 0 },
    seed: n.toString(16).padStart(32, '0'),
    ...extra,
  };
}
const look = (objectId: string, rest: Record<string, unknown>): SceneLook =>
  ({ schemaVersion: 'scene-look.v1', generatorVersion: 'worldmap.v1', objectId, ...rest }) as SceneLook;

const system = descriptor(100, 'system', fixtureId(1), -150, -150);
const star = descriptor(101, 'star', system.objectId, 150, -150);
const near = descriptor(102, 'planet', system.objectId, 150, 150, { palette: 'sage' });
const far = descriptor(103, 'planet', system.objectId, -750, -150, { palette: 'cobalt' });
const region = descriptor(200, 'region', near.objectId, 0, 0);
const looks = looksById([
  look(system.objectId, { kind: 'system', haze: 'coral' }),
  look(near.objectId, {
    kind: 'planet',
    type: 'frozen',
    rings: true,
    moon: false,
    hueShift: 40,
    variant: 1,
    siteCount: 7,
  }),
  look(far.objectId, { kind: 'planet', type: 'gas', rings: true, moon: true, hueShift: -20, variant: 0, siteCount: 7 }),
]);
const input = (overrides: Partial<UniverseSpaceInput> = {}): UniverseSpaceInput => ({
  index: indexUniverse([system, star, near, far, region], []),
  looks,
  stations: [],
  dustCueIds: [],
  lately: false,
  lastPlaceId: undefined,
  ...overrides,
});
const station = (n: number, systemId: string, planetId?: string): RoomStation =>
  ({
    room: { roomId: fixtureId(n), name: `Room ${n}` },
    standing: 'member',
    placement: { systemId, ...(planetId ? { planetId } : {}) },
  }) as unknown as RoomStation;

describe('laying out the universe for the space views', () => {
  it('draws type, rings, moon, hue and haze from the server looks, never from the seed', () => {
    const [placed] = layOutUniverse(input()).definition.systems;
    expect(placed!.family).toBe('coral');
    const byId = new Map(placed!.planets.map((planet) => [planet.id, planet]));
    expect(byId.get(near.objectId)).toMatchObject({
      type: 'frozen',
      rings: true,
      moon: false,
      hueShift: 40,
      variant: 1,
    });
    expect(byId.get(far.objectId)).toMatchObject({ type: 'gas', rings: true, moon: true, hueShift: -20 });
    // Two planets with one seed but different looks differ: the look decides.
    const same = { ...far, seed: near.seed };
    const [other] = layOutUniverse(input({ index: indexUniverse([system, star, near, same], []) })).definition.systems;
    expect(other!.planets.map((planet) => planet.type).sort()).toEqual(['frozen', 'gas']);
  });

  it('draws a place with no look plainly: a colour set from its palette, teal haze, no rings or moon', () => {
    const [placed] = layOutUniverse(input({ looks: new Map() })).definition.systems;
    expect(placed!.family).toBe('teal');
    const plain = placed!.planets.map((planet) => [planet.id, planet.type, planet.rings, planet.moon]);
    expect(plain).toContainEqual([near.objectId, 'lush', undefined, undefined]);
    expect(plain).toContainEqual([far.objectId, 'ocean', undefined, undefined]);
  });

  it('keeps every place where it was when others arrive, in any input order', () => {
    const before = layOutUniverse(input()).definition.systems[0]!;
    const later = descriptor(104, 'planet', system.objectId, 150, -450);
    const other = descriptor(105, 'system', fixtureId(1), 450, 150);
    const grown = layOutUniverse(
      input({ index: indexUniverse([other, later, region, far, near, star, system], []) }),
    ).definition;
    const after = grown.systems.find((candidate) => candidate.id === system.objectId)!;
    expect(after.position).toEqual(before.position);
    expect(after.sunRadius).toBe(before.sunRadius);
    for (const planet of before.planets)
      expect(after.planets.find((candidate) => candidate.id === planet.id)).toEqual(planet);
  });

  it('puts planets on orbits by their distance from the star and sizes the sun by seed alone', () => {
    const [placed] = layOutUniverse(input()).definition.systems;
    const [inner, outer] = [near, far].map((planet) => placed!.planets.find((p) => p.id === planet.objectId)!);
    expect(outer!.orbitRadius).toBeGreaterThan(inner!.orbitRadius);
    const quiet = { ...system, activity: { availability: 'available', state: 'quiet' } } satisfies SceneDescriptor;
    const quietLayout = layOutUniverse(input({ index: indexUniverse([quiet, star, near, far], []) })).definition;
    expect(quietLayout.systems[0]!.sunRadius).toBe(placed!.sunRadius);
  });

  it('turns places calm only under Lately, and only the quiet ones', () => {
    const quiet = { ...system, activity: { availability: 'available', state: 'quiet' } } satisfies SceneDescriptor;
    const index = indexUniverse([quiet, star, near, far], []);
    expect(layOutUniverse(input({ index })).definition.systems[0]!.calm).toBeUndefined();
    const lately = layOutUniverse(input({ index, lately: true })).definition.systems[0]!;
    expect(lately.calm).toBe(true);
    expect(lately.planets.every((planet) => planet.calm === undefined)).toBe(true);
  });

  it('parks the ship at the planet of the last place, and not under Lately', () => {
    const index = indexUniverse([system, star, near, far, region], []);
    expect(shipPlanetOf(index, near.objectId)).toBe(near.objectId);
    expect(shipPlanetOf(index, region.objectId)).toBe(near.objectId);
    expect(shipPlanetOf(index, system.objectId)).toBeUndefined();
    expect(shipPlanetOf(index, undefined)).toBeUndefined();
    expect(layOutUniverse(input({ lastPlaceId: region.objectId })).definition.shipPlanetId).toBe(near.objectId);
    expect(
      layOutUniverse(input({ lastPlaceId: region.objectId, lately: true })).definition.shipPlanetId,
    ).toBeUndefined();
  });

  it('places a station beyond its system orbits, drops one whose system is not on the map, and dims it under Lately', () => {
    const stations = [
      station(300, system.objectId),
      station(301, system.objectId, near.objectId),
      station(302, fixtureId(999)),
    ];
    const space = layOutUniverse(input({ stations }));
    expect(space.definition.stations!.map((entry) => entry.id)).toEqual([fixtureId(300), fixtureId(301)]);
    const [home] = space.definition.systems;
    const [round, beside] = space.definition.stations!;
    const reach = (entry: NonNullable<typeof round>) =>
      Math.hypot(entry.position.x - home!.position.x, entry.position.z - home!.position.z);
    expect(reach(round!)).toBeGreaterThan(Math.max(...home!.planets.map((planet) => planet.orbitRadius)));
    expect(reach(beside!)).toBeGreaterThan(home!.planets.find((planet) => planet.id === near.objectId)!.orbitRadius);
    expect(layOutUniverse(input({ stations, lately: true })).definition.stations!.every((entry) => entry.calm)).toBe(
      true,
    );
    expect(space.systemFocus(system.objectId)!.radius).toBeGreaterThan(reach(round!));
  });

  it('carries a room’s emblem and palette to its station, and nothing else of its face', () => {
    const kit = {
      version: 'station-kit.v1',
      palette: { ground: 'forest', accent: 'amber', ink: 'cream' },
      emblem: { frame: 'shield', glyph: 'centre-circle' },
      motif: 'chalk-lines',
      motion: 'draw',
      cast: { explainer: 'star', skeptic: 'gear' },
    };
    const faced = {
      ...station(310, system.objectId),
      room: { roomId: fixtureId(310), name: 'Room 310', identity: { kit } },
    } as unknown as RoomStation;
    const [withFace, plain] = layOutUniverse(input({ stations: [faced, station(311, system.objectId)] })).definition
      .stations!;
    expect(withFace!.emblem).toEqual({ emblem: kit.emblem, palette: kit.palette });
    expect(plain!.emblem).toBeUndefined();
  });

  it('carries a member’s sky to the station, and none to a station without one', () => {
    const sky = { lit: 3, of: 7, state: 'forming', finished: 0 };
    const member = { ...station(320, system.objectId), sky } as unknown as RoomStation;
    const [withSky, plain] = layOutUniverse(input({ stations: [member, station(321, system.objectId)] })).definition
      .stations!;
    expect(withSky!.sky).toEqual(sky);
    expect(plain!).not.toHaveProperty('sky');
  });

  it('carries what is live to a member’s station, and none to a station that is not live', () => {
    const live = {
      ...station(320, system.objectId),
      sky: { lit: 3, of: 7, state: 'forming', finished: 0 },
      live: 'reel',
    } as unknown as RoomStation;
    const [lit, quiet] = layOutUniverse(input({ stations: [live, station(321, system.objectId)] })).definition
      .stations!;
    expect(lit!.live).toBe('reel');
    expect(quiet!).not.toHaveProperty('live');
  });

  it('draws one large dust cloud at the centre before any place exists, else small ones past the systems', () => {
    const empty = indexUniverse([], []);
    const lone = layOutUniverse(input({ index: empty, dustCueIds: [fixtureId(1)] })).definition.dust!;
    expect(lone).toHaveLength(1);
    expect(lone[0]!.position).toEqual({ x: 0, y: 0, z: 0 });
    expect(lone[0]!.radius).toBeGreaterThan(4);
    // It is framed tighter than its radius, so it runs past both edges of a phone, as U01 Emerging draws it.
    const framed = layOutUniverse(input({ index: empty, dustCueIds: [fixtureId(1)] })).universeFocus;
    expect(framed.halfWidth).toBeLessThan(lone[0]!.radius);
    const space = layOutUniverse(input({ dustCueIds: [fixtureId(3), fixtureId(2)] }));
    const { universeFocus } = space;
    for (const cloud of space.definition.dust!)
      expect(
        Math.hypot(cloud.position.x - universeFocus.center.x, cloud.position.z - universeFocus.center.z),
      ).toBeGreaterThan(Math.max(universeFocus.halfWidth, universeFocus.halfDepth));
    expect(space.definition.dust!.map((cloud) => cloud.id)).toEqual([fixtureId(2), fixtureId(3)]);
  });

  it('reaches past every orbit and every cloud, which sit outside the focus, so the outer stop can hold all of it', () => {
    const space = layOutUniverse(input({ dustCueIds: [fixtureId(3), fixtureId(2)] }));
    const { universeFocus, wholeReach } = space;
    const from = (position: { x: number; z: number }) =>
      Math.hypot(position.x - universeFocus.center.x, position.z - universeFocus.center.z);
    expect(wholeReach).toBeGreaterThan(Math.max(universeFocus.halfWidth, universeFocus.halfDepth));
    for (const cloud of space.definition.dust!)
      expect(wholeReach).toBeGreaterThanOrEqual(from(cloud.position) + cloud.radius);
    for (const system of space.definition.systems) expect(wholeReach).toBeGreaterThan(from(system.position));
    expect(layOutUniverse(input({})).wholeReach).toBeLessThan(wholeReach);
  });
});

describe('laying out a map at scale (D-417)', () => {
  /** `count` systems, each with a star; only the first `loaded` systems have planets (the rest are not loaded yet). */
  function map(count: number, loaded: number): SceneDescriptor[] {
    const side = Math.ceil(Math.sqrt(count));
    const all: SceneDescriptor[] = [];
    for (let n = 0; n < count; n++) {
      const at = { x: ((n % side) - side / 2) * 900, y: (Math.floor(n / side) - side / 2) * 900 };
      const home = descriptor(10_000 + n * 10, 'system', fixtureId(1), at.x, at.y);
      all.push(home, descriptor(10_001 + n * 10, 'star', home.objectId, at.x, at.y));
      if (n < loaded)
        for (let k = 0; k < 3; k++)
          all.push(descriptor(10_002 + n * 10 + k, 'planet', home.objectId, at.x + 300 * (k + 1), at.y));
    }
    return all;
  }

  it('draws a system whose planets are not loaded yet as its sun alone, at the place the sky gave it', () => {
    const descriptors = map(8, 2);
    const { definition } = layOutUniverse(input({ index: indexUniverse(descriptors, []), looks: new Map() }));
    expect(definition.systems).toHaveLength(8);
    const planets = definition.systems.map((placed) => placed.planets.length).sort();
    expect(planets).toEqual([0, 0, 0, 0, 0, 0, 3, 3]);
    const bare = definition.systems.find((placed) => placed.planets.length === 0)!;
    expect(Number.isFinite(bare.position.x)).toBe(true);
    // Its bounds are its sun's alone, and the universe still frames it.
    expect(bare.sunRadius).toBeGreaterThan(0.6);
  });

  it('lays out five thousand systems in a blink, with bounds that fit them all and no call that spreads them', () => {
    const descriptors = map(5000, 24);
    const index = indexUniverse(descriptors, []);
    const started = performance.now();
    const space = layOutUniverse(input({ index, looks: new Map() }));
    const took = performance.now() - started;
    expect(space.definition.systems).toHaveLength(5000);
    expect(took).toBeLessThan(500);
    const focus = space.universeFocus;
    expect(focus.halfWidth).toBeGreaterThan(300);
    for (const placed of space.definition.systems) {
      expect(Math.abs(placed.position.x - focus.center.x)).toBeLessThanOrEqual(focus.halfWidth);
      expect(Math.abs(placed.position.z - focus.center.z)).toBeLessThanOrEqual(focus.halfDepth);
    }
  });

  it('puts every system where its anchor says, however many others there are', () => {
    const few = layOutUniverse(input({ index: indexUniverse(map(10, 0), []), looks: new Map() })).definition.systems;
    const many = layOutUniverse(input({ index: indexUniverse(map(1000, 0), []), looks: new Map() })).definition.systems;
    // The first ten systems of the two maps sit on different grids (the side differs) but each at its own anchor.
    const byAnchor = (placed: (typeof few)[number], descriptors: SceneDescriptor[]) =>
      descriptors.find((candidate) => candidate.objectId === placed.id)!.anchor;
    for (const [definition, descriptors] of [
      [few, map(10, 0)],
      [many, map(1000, 0)],
    ] as const)
      for (const placed of definition.slice(0, 20)) {
        const anchor = byAnchor(placed, descriptors);
        expect(Math.abs(placed.position.x - (anchor.x / 300) * 3.2)).toBeLessThanOrEqual(0.7 + 1e-9);
        expect(Math.abs(placed.position.z - (anchor.y / 300) * 3.2)).toBeLessThanOrEqual(0.7 + 1e-9);
      }
  });
});
