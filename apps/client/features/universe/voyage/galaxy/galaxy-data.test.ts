import type { SpaceAnchor } from '../../space/space-surface';
import type { SpacePlanetDefinition, SpaceSystemDefinition } from '../../space/space-definition';
import { galaxyShape, starSlot } from './galaxy-shape';
import {
  galaxyAnchorNamed,
  galaxyKey,
  galaxyWorldOf,
  galaxyWorldsOf,
  planetPoint,
  starPoint,
  turnOf,
} from './galaxy-data';
import { placeOnGalaxy, planetOnDisc, SCALE_A, leanFor } from './galaxy-stops';

const topic = (id: string, name: string): SpacePlanetDefinition => ({
  id,
  name,
  type: 'ocean',
  orbitRadius: 1.5,
  startAngle: 0,
});
const system = (...topics: SpacePlanetDefinition[]): SpaceSystemDefinition => ({
  id: 'g',
  name: 'Machine learning',
  family: 'cobalt',
  position: { x: 4, z: -3 },
  sunRadius: 0.7,
  planetRadius: 0.3,
  speed: 0.1,
  orbitFalloff: 0.8,
  planets: topics,
});
const facets = (map: Record<string, readonly string[]>) =>
  new Map(
    Object.entries(map).map(([id, ids]) => [id, ids.map((objectId) => ({ objectId, label: `Facet ${objectId}` }))]),
  );

describe('a galaxy made of real data', () => {
  // Ids are time-ordered: a topic that forms later sorts after, whatever its name.
  const first = topic('0190-a', 'Zebra topic');
  const second = topic('0190-b', 'Apple topic');
  const third = topic('0190-c', 'Mango topic');

  it('has a star for each topic in the order they formed, not the order of their names', () => {
    const world = galaxyWorldOf(system(second, first), facets({}), 0, { x: 4, z: -3 });
    expect(world.stars.map((star) => star.topicId)).toEqual(['0190-a', '0190-b']);
    expect(world.subject.stars.map((star) => star.name)).toEqual(['Zebra topic', 'Apple topic']);
  });

  it('keeps the star it was: its system, its planets the topics in the order they formed, one for each star', () => {
    const world = galaxyWorldOf(system(second, first), facets({}), 0, { x: 4, z: -3 });
    expect(world.former.name).toBe('Machine learning');
    expect(world.former.planets.map((planet) => planet.id)).toEqual(world.stars.map((star) => star.topicId));
    // Its planets keep the orbits they had, so the moment starts from the star as it was drawn.
    expect(world.former.planets.map((planet) => planet.orbitRadius)).toEqual([1.5, 1.5]);
    expect(world.former.position).toEqual({ x: 0, z: 0 });
  });

  it('is append-only: a topic that forms later takes the next slot and no star moves', () => {
    const before = galaxyWorldOf(system(first, second), facets({}), 0, { x: 4, z: -3 });
    const after = galaxyWorldOf(system(third, second, first), facets({}), 0, { x: 4, z: -3 });
    const motion = { turn: 0.7, t: 12 };
    for (const star of before.stars)
      expect(starPoint(after, star.topicId, motion)).toEqual(starPoint(before, star.topicId, motion));
    expect(starPoint(after, '0190-c', motion)).toBeDefined();
    expect(starPoint(before, '0190-c', motion)).toBeUndefined();
  });

  it('puts a star on the slot the shape gives it, inside the reach the old star had', () => {
    const world = galaxyWorldOf(system(first, second), facets({}), 0, { x: 4, z: -3 });
    const motion = { turn: 0.3, t: 0 };
    const expected = placeOnGalaxy(starSlot(1, world.subject.shape), {
      centre: [4, 0, -3],
      radius: SCALE_A.radius,
      lean: leanFor(world.subject.shape.tilt),
      turn: motion.turn,
    });
    expect(starPoint(world, '0190-b', motion)).toEqual(expected);
    for (const star of world.stars) {
      const at = starPoint(world, star.topicId, motion)!;
      expect(Math.hypot(at[0] - 4, at[1], at[2] + 3)).toBeLessThanOrEqual(SCALE_A.radius);
    }
  });

  it('makes a topic’s facets the planets of its star, in the order they formed, each by its own id', () => {
    const world = galaxyWorldOf(system(first), facets({ '0190-a': ['f2', 'f1', 'f3'] }), 0, { x: 4, z: -3 });
    expect(world.stars[0]!.facetIds).toEqual(['f1', 'f2', 'f3']);
    expect(world.subject.stars[0]!.planets.map((planet) => planet.name)).toEqual(['Facet f1', 'Facet f2', 'Facet f3']);
    const motion = { turn: 0, t: 5 };
    const expected = placeOnGalaxy(
      planetOnDisc(starSlot(0, world.subject.shape), world.subject.stars[0]!, 1, motion.t, SCALE_A),
      {
        centre: [4, 0, -3],
        radius: SCALE_A.radius,
        lean: leanFor(world.subject.shape.tilt),
        turn: 0,
      },
    );
    expect(planetPoint(world, '0190-a', 'f2', motion)).toEqual(expected);
    expect(planetPoint(world, '0190-a', 'nope', motion)).toBeUndefined();
    expect(planetPoint(world, 'nope', 'f2', motion)).toBeUndefined();
  });

  it('has a shape of its own from its name and its place among the person’s galaxies', () => {
    const one = galaxyWorldOf(system(first), facets({}), 0, { x: 0, z: 0 });
    const next = galaxyWorldOf(system(first), facets({}), 1, { x: 0, z: 0 });
    expect(one.subject.shape).toEqual(galaxyShape('Machine learning', 0));
    expect(next.subject.shape).toEqual(galaxyShape('Machine learning', 1));
    expect(next.subject.shape.tilt).not.toBe(one.subject.shape.tilt);
  });

  it('turns by itself except under reduced motion', () => {
    const world = galaxyWorldOf(system(first), facets({}), 0, { x: 0, z: 0 });
    expect(turnOf(world, 10, true)).toBeGreaterThan(turnOf(world, 0, true));
    expect(turnOf(world, 10, false)).toBe(world.subject.shape.phase);
  });

  it('has a key that changes with anything drawn of it and with nothing else', () => {
    const base = galaxyWorldOf(system(first), facets({ '0190-a': ['f1'] }), 0, { x: 4, z: -3 });
    expect(galaxyKey(galaxyWorldOf(system(first), facets({ '0190-a': ['f1'] }), 0, { x: 4, z: -3 }))).toBe(
      galaxyKey(base),
    );
    expect(galaxyKey(galaxyWorldOf(system(first, second), facets({ '0190-a': ['f1'] }), 0, { x: 4, z: -3 }))).not.toBe(
      galaxyKey(base),
    );
    expect(galaxyKey(galaxyWorldOf(system(first), facets({ '0190-a': ['f1', 'f2'] }), 0, { x: 4, z: -3 }))).not.toBe(
      galaxyKey(base),
    );
    expect(galaxyKey(galaxyWorldOf(system(first), facets({ '0190-a': ['f1'] }), 0, { x: 5, z: -3 }))).not.toBe(
      galaxyKey(base),
    );
  });
});

describe('the galaxies of a map', () => {
  it('are the systems the read names, in the order they formed, and none the map does not draw', () => {
    const a = { ...system(topic('t1', 'One')), id: 'a', name: 'A' };
    const b = { ...system(topic('t2', 'Two')), id: 'b', name: 'B' };
    const { key, worlds } = galaxyWorldsOf(['b', 'gone', 'a'], [a, b], facets({}));
    expect(worlds.map((world) => world.systemId)).toEqual(['b', 'a']);
    // The shape follows the place among the person's galaxies, as they formed.
    expect(worlds[1]!.subject.shape).toEqual(galaxyShape('A', 2));
    expect(key).toBe(worlds.map(galaxyKey).join('||'));
    expect(galaxyWorldsOf([], [a, b], facets({})).worlds).toEqual([]);
  });

  it('leaves out a galaxy the read does not hold as a star yet, and keeps the shape of the ones after it as if it were there', () => {
    const a = { ...system(topic('t1', 'One')), id: 'a', name: 'A' };
    const b = { ...system(topic('t2', 'Two')), id: 'b', name: 'B' };
    const before = galaxyWorldsOf(['a', 'b'], [a, b], facets({}), new Set(['b']));
    expect(before.worlds.map((world) => world.systemId)).toEqual(['b']);
    expect(before.worlds[0]!.subject.shape).toEqual(galaxyShape('B', 1));
    // When it joins, nothing already drawn changes shape.
    const after = galaxyWorldsOf(['a', 'b'], [a, b], facets({}), new Set(['a', 'b']));
    expect(after.worlds.map((world) => world.systemId)).toEqual(['a', 'b']);
    expect(after.worlds[1]!.subject.shape).toEqual(before.worlds[0]!.subject.shape);
    expect(galaxyWorldsOf(['a', 'b'], [a, b], facets({}), new Set()).worlds).toEqual([]);
  });
});

describe('what a galaxy names', () => {
  const anchor = (kind: SpaceAnchor['kind'], systemId: string | null): SpaceAnchor => ({
    id: 'x',
    kind,
    name: 'X',
    systemId,
    x: 0,
    y: 0,
    radiusPx: 4,
    visible: true,
  });
  it('is its stars at the galaxy and the planets of one star at that star', () => {
    expect(galaxyAnchorNamed(anchor('system', 'g'), { stop: 'galaxy', systemId: 'g', planetId: null })).toBe(true);
    // At the heart nothing is named: the stars stand far off the screen.
    expect(
      galaxyAnchorNamed(anchor('system', 'g'), { stop: 'galaxy', systemId: 'g', planetId: null, heart: true }),
    ).toBe(false);
    // The scene's own anchor of the galaxy's system is the system itself, which the galaxy layer draws instead.
    expect(
      galaxyAnchorNamed({ ...anchor('system', 'g'), id: 'g' }, { stop: 'galaxy', systemId: 'g', planetId: null }),
    ).toBe(false);
    expect(galaxyAnchorNamed(anchor('planet', 't'), { stop: 'galaxy', systemId: 'g', planetId: null })).toBe(false);
    expect(galaxyAnchorNamed(anchor('planet', 't'), { stop: 'star', systemId: 'g', planetId: 't' })).toBe(true);
    // The planets of another star, and the stars, are not named from inside one.
    expect(galaxyAnchorNamed(anchor('planet', 'u'), { stop: 'star', systemId: 'g', planetId: 't' })).toBe(false);
    expect(galaxyAnchorNamed(anchor('system', 'g'), { stop: 'star', systemId: 'g', planetId: 't' })).toBe(false);
    expect(galaxyAnchorNamed(anchor('planet', 't'), { stop: 'planet', systemId: 'g', planetId: 't' })).toBe(false);
  });
});
