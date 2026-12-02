import type { RoomStation } from '@knowscroll/contracts';
import type { SceneDescriptor, SceneLook } from '@knowscroll/scene-core';
import { fixtureId, sceneFixture } from '../universe.fixture';
import { indexUniverse } from '../universe-layout';
import { SUPERCLUSTER_RADIUS, placeGroups, spareStarPoint } from '../voyage/groups/group-layout';
import type { SpaceSystemDefinition } from './space-definition';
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

describe('laying out with and without a groups read (#871)', () => {
  const systemB = descriptor(110, 'system', fixtureId(1), 750, 450);
  const starB = descriptor(111, 'star', systemB.objectId, 750, 450);
  const planetB = descriptor(112, 'planet', systemB.objectId, 1050, 450, { palette: 'ochre' });
  const systemC = descriptor(120, 'system', fixtureId(1), -1050, 750);
  const starC = descriptor(121, 'star', systemC.objectId, -1050, 750);
  const several = (): UniverseSpaceInput =>
    input({
      index: indexUniverse([system, star, near, far, region, systemB, starB, planetB, systemC, starC], []),
      stations: [station(300, system.objectId), station(301, systemB.objectId, planetB.objectId)],
      dustCueIds: [fixtureId(3), fixtureId(2)],
    });

  it('without groups, returns exactly what it returned before groups existed, pinned from the code as it was', () => {
    const space = layOutUniverse(several());
    expect({ ...space, systemFocus: undefined }).toMatchInlineSnapshot(`
     {
       "definition": {
         "camera": {
           "drift": 0.9,
           "fogRange": [
             46,
             105,
           ],
           "position": [
             0,
             22,
             46,
           ],
           "target": [
             0,
             0,
             2,
           ],
         },
         "dust": [
           {
             "dots": 700,
             "id": "0199a000-0000-7000-8000-000000000002",
             "position": {
               "x": 2.5486038187432722,
               "y": 0.5,
               "z": -10.490471615168024,
             },
             "radius": 2.6,
           },
           {
             "dots": 700,
             "id": "0199a000-0000-7000-8000-000000000003",
             "position": {
               "x": 17.508875577935854,
               "y": 0.5,
               "z": 0.9651146393050527,
             },
             "radius": 2.6,
           },
         ],
         "stations": [
           {
             "id": "0199a000-0000-7000-8000-00000000012c",
             "name": "Room 300",
             "position": {
               "x": 1.6824406435535595,
               "y": 0.6,
               "z": 0.2595596627636514,
             },
             "systemId": "0199a000-0000-7000-8000-000000000064",
           },
           {
             "id": "0199a000-0000-7000-8000-00000000012d",
             "name": "Room 301",
             "position": {
               "x": 10.00351597929935,
               "y": 0.6,
               "z": 5.666140803919134,
             },
             "systemId": "0199a000-0000-7000-8000-00000000006e",
           },
         ],
         "systems": [
           {
             "family": "coral",
             "id": "0199a000-0000-7000-8000-000000000064",
             "name": "CI system 100",
             "orbitFalloff": 0.8,
             "planetRadius": 0.3,
             "planets": [
               {
                 "hueShift": 40,
                 "id": "0199a000-0000-7000-8000-000000000066",
                 "moon": false,
                 "name": "CI planet 102",
                 "orbitRadius": 1.5233936064876616,
                 "rings": true,
                 "startAngle": 1.5707963267948966,
                 "type": "frozen",
                 "variant": 1,
               },
               {
                 "hueShift": -20,
                 "id": "0199a000-0000-7000-8000-000000000067",
                 "moon": true,
                 "name": "CI planet 103",
                 "orbitRadius": 3.0861668144818393,
                 "rings": true,
                 "startAngle": 3.141592653589793,
                 "type": "gas",
                 "variant": 0,
               },
             ],
             "position": {
               "x": -2.141813034750521,
               "z": -1.443107774714008,
             },
             "speed": 0.1,
             "sunRadius": 0.7876205865200608,
           },
           {
             "family": "teal",
             "id": "0199a000-0000-7000-8000-00000000006e",
             "name": "CI system 110",
             "orbitFalloff": 0.8,
             "planetRadius": 0.3,
             "planets": [
               {
                 "hueShift": 0,
                 "id": "0199a000-0000-7000-8000-000000000070",
                 "name": "CI planet 112",
                 "orbitRadius": 1.7207560972776264,
                 "startAngle": 0,
                 "type": "barren",
               },
             ],
             "position": {
               "x": 7.426627059513703,
               "z": 4.518835937976838,
             },
             "speed": 0.1,
             "sunRadius": 0.7142234123777598,
           },
           {
             "family": "teal",
             "id": "0199a000-0000-7000-8000-000000000078",
             "name": "CI system 120",
             "orbitFalloff": 0.8,
             "planetRadius": 0.3,
             "planets": [],
             "position": {
               "x": -11.143175969645382,
               "z": 8.367682816879825,
             },
             "speed": 0.1,
             "sunRadius": 0.7334624535962939,
           },
         ],
       },
       "systemFocus": undefined,
       "universeFocus": {
         "center": {
           "x": -1.7478964064270262,
           "z": 2.669204113841989,
         },
         "halfDepth": 8.198478703037836,
         "halfWidth": 11.895279563218356,
         "kind": "universe",
       },
       "wholeReach": 21.932024937780593,
     }
    `);
    expect([system, systemB, systemC].map((home) => space.systemFocus(home.objectId))).toMatchInlineSnapshot(`
     [
       {
         "center": {
           "x": -2.141813034750521,
           "z": -1.443107774714008,
         },
         "kind": "system",
         "radius": 5.386166814481839,
         "systemId": "0199a000-0000-7000-8000-000000000064",
       },
       {
         "center": {
           "x": 7.426627059513703,
           "z": 4.518835937976838,
         },
         "kind": "system",
         "radius": 4.020756097277626,
         "systemId": "0199a000-0000-7000-8000-00000000006e",
       },
       {
         "center": {
           "x": -11.143175969645382,
           "z": 8.367682816879825,
         },
         "kind": "system",
         "radius": 2.7,
         "systemId": "0199a000-0000-7000-8000-000000000078",
       },
     ]
    `);
  });

  /** The first two systems are in one cluster; the third is a star formed since the read. */
  const groupsOf = (systemIds: readonly string[]) =>
    placeGroups({
      superclusters: [{ id: 'super' }],
      clusters: [{ id: 'cluster', superclusterId: 'super' }],
      stars: systemIds.map((systemId) => ({ systemId, clusterId: 'cluster' })),
    });
  const without = (definition: SpaceSystemDefinition) => ({ ...definition, position: undefined });

  it('with groups, puts every grouped system at its placed position and changes nothing else of it', () => {
    const groups = groupsOf([system.objectId, systemB.objectId]);
    const before = layOutUniverse(several()).definition.systems;
    const after = layOutUniverse({ ...several(), groups }).definition.systems;
    for (const placed of after.slice(0, 2)) expect(placed.position).toEqual(groups.stars.get(placed.id));
    // The descriptors are the server's: planets keep their bands and angles, and the sun its size.
    after.forEach((placed, at) => expect(without(placed)).toEqual(without(before[at]!)));
    expect(after.map((placed) => placed.id)).toEqual(before.map((placed) => placed.id));
  });

  it('keeps a station beside its system, as far from it as without groups', () => {
    const groups = groupsOf([system.objectId, systemB.objectId]);
    const plain = layOutUniverse(several()).definition;
    const grouped = layOutUniverse({ ...several(), groups }).definition;
    grouped.stations!.forEach((placed, at) => {
      const home = grouped.systems.find((candidate) => candidate.id === placed.systemId)!;
      const was = plain.stations![at]!;
      const wasHome = plain.systems.find((candidate) => candidate.id === was.systemId)!;
      expect(placed.position.x - home.position.x).toBeCloseTo(was.position.x - wasHome.position.x, 9);
      expect(placed.position.z - home.position.z).toBeCloseTo(was.position.z - wasHome.position.z, 9);
      expect(placed.position.y).toBe(was.position.y);
    });
  });

  it('parks a star the read does not hold at a spot of its own, far from every group, and outside the frame', () => {
    const groups = groupsOf([system.objectId]);
    const late = descriptor(130, 'system', fixtureId(1), 0, 0);
    const lateStar = descriptor(131, 'star', late.objectId, 0, 0);
    const space = layOutUniverse({
      ...several(),
      index: indexUniverse([system, star, systemB, starB, planetB, systemC, starC, late, lateStar], []),
      groups,
    });
    const at = (id: string) => space.definition.systems.find((placed) => placed.id === id)!.position;
    expect(at(system.objectId)).toEqual(groups.stars.get(system.objectId));
    for (const parked of [systemB, systemC, late]) expect(at(parked.objectId)).toEqual(spareStarPoint(parked.objectId));
    // Parked stars do not widen the frame: it is the supercluster's disc, as with no parked star at all.
    const alone = layOutUniverse({ ...several(), groups }).universeFocus;
    expect(space.universeFocus).toEqual(alone);
    expect(space.wholeReach).toBeLessThan(SUPERCLUSTER_RADIUS * 2);
  });

  it('moves no other parked star when one of them is grouped, and none of the frame', () => {
    const before = layOutUniverse({ ...several(), groups: groupsOf([system.objectId]) });
    const after = layOutUniverse({ ...several(), groups: groupsOf([system.objectId, systemB.objectId]) });
    const at = (space: typeof before, id: string) =>
      space.definition.systems.find((placed) => placed.id === id)!.position;
    // C stays parked where it was while B goes into its cluster.
    expect(at(after, systemC.objectId)).toEqual(at(before, systemC.objectId));
    expect(at(after, systemB.objectId)).not.toEqual(at(before, systemB.objectId));
    expect(after.universeFocus.halfWidth).toBeGreaterThanOrEqual(SUPERCLUSTER_RADIUS - 1e-6);
  });

  it('leaves every grouped system where it was when a star joins the read', () => {
    const before = layOutUniverse({ ...several(), groups: groupsOf([system.objectId]) }).definition.systems;
    const after = layOutUniverse({ ...several(), groups: groupsOf([system.objectId, systemB.objectId]) }).definition
      .systems;
    expect(after.find((placed) => placed.id === system.objectId)!.position).toEqual(
      before.find((placed) => placed.id === system.objectId)!.position,
    );
  });

  it('with a read that holds no star yet, returns exactly what it returns without groups', () => {
    const empty = placeGroups({ superclusters: [], clusters: [], stars: [] });
    const plain = layOutUniverse(several());
    const same = layOutUniverse({ ...several(), groups: empty });
    expect({ ...same, systemFocus: undefined }).toEqual({ ...plain, systemFocus: undefined });
    expect(same.systemFocus(system.objectId)).toEqual(plain.systemFocus(system.objectId));
  });

  it('frames the grouped systems: bounds, reach and each system’s focus follow the new positions', () => {
    const groups = groupsOf([system.objectId, systemB.objectId, systemC.objectId]);
    const space = layOutUniverse({ ...several(), groups });
    const { universeFocus } = space;
    for (const placed of space.definition.systems) {
      expect(Math.abs(placed.position.x - universeFocus.center.x)).toBeLessThanOrEqual(universeFocus.halfWidth);
      expect(Math.abs(placed.position.z - universeFocus.center.z)).toBeLessThanOrEqual(universeFocus.halfDepth);
      expect(space.systemFocus(placed.id)!.center).toEqual(placed.position);
    }
    // The widest thing is a supercluster's nominal disc, which the frame holds exactly.
    expect(space.wholeReach).toBeGreaterThanOrEqual(Math.max(universeFocus.halfWidth, universeFocus.halfDepth) - 1e-6);
  });

  it('frames the whole universe at least as wide as every supercluster it holds, however few stars they have', () => {
    const groups = groupsOf([system.objectId]);
    const { universeFocus } = layOutUniverse({ ...several(), groups });
    const disc = groups.superclusters.get('super')!;
    expect(universeFocus.center.x - universeFocus.halfWidth).toBeLessThanOrEqual(disc.x - disc.radius + 1e-6);
    expect(universeFocus.center.x + universeFocus.halfWidth).toBeGreaterThanOrEqual(disc.x + disc.radius - 1e-6);
    expect(universeFocus.center.z - universeFocus.halfDepth).toBeLessThanOrEqual(disc.z - disc.radius + 1e-6);
    expect(universeFocus.center.z + universeFocus.halfDepth).toBeGreaterThanOrEqual(disc.z + disc.radius - 1e-6);
  });

  it('keeps forming dust beside the stars, not out at the rim of the wider frame', () => {
    const grouped = layOutUniverse({
      ...several(),
      dustCueIds: [fixtureId(900), fixtureId(901)],
      groups: groupsOf([system.objectId, systemB.objectId, systemC.objectId]),
    }).definition;
    expect(grouped.dust).toHaveLength(2);
    for (const cloud of grouped.dust!) {
      const nearest = Math.min(
        ...grouped.systems.map((placed) =>
          Math.hypot(placed.position.x - cloud.position.x, placed.position.z - cloud.position.z),
        ),
      );
      // The same rule as without groups: a few units past the stars' own bounds (the supercluster's disc is not its measure).
      expect(nearest).toBeLessThan(30);
    }
  });
});
