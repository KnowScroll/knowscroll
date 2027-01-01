import type { UniverseView } from '../universe-layout';
import {
  goToStop,
  onStage,
  placeTargets,
  railOf,
  standClearOf,
  type Box,
  type OuterSwitch,
  type RailReach,
} from './rail-stops';

const OWN: RailReach = { otherUniverses: true, ground: true };
const FRIEND: RailReach = { otherUniverses: false, ground: false };
const OWN_WEB: RailReach = { otherUniverses: true, ground: true, web: true };
const names = (at: Parameters<typeof railOf>[0], reach = OWN) => railOf(at, reach).map((stop) => stop.name);

describe('the stops the rail lists', () => {
  it('lists other universes and the whole universe at your universe, the universe current', () => {
    expect(names('universe')).toEqual(['Other universes', 'Universe']);
    expect(railOf('universe', OWN).find((stop) => stop.current)?.stop).toBe('universe');
  });

  it('lists the star once you are at it, and the planet and the ground once you are at a planet you may land on', () => {
    expect(names('star')).toEqual(['Other universes', 'Universe', 'Star']);
    expect(names('planet')).toEqual(['Other universes', 'Universe', 'Star', 'Planet', 'Ground']);
    expect(names('ground')).toEqual(['Other universes', 'Universe', 'Star', 'Planet', 'Ground']);
    expect(
      railOf('ground', OWN)
        .filter((stop) => stop.current)
        .map((stop) => stop.stop),
    ).toEqual(['ground']);
  });

  it('never lists other universes in a friend’s Universe, nor the ground of a friend’s planet', () => {
    expect(names('universe', FRIEND)).toEqual(['Universe']);
    expect(names('planet', FRIEND)).toEqual(['Universe', 'Star', 'Planet']);
  });

  it('marks other universes current past your rim', () => {
    expect(railOf('outer', OWN).map((stop) => [stop.name, stop.current])).toEqual([
      ['Other universes', true],
      ['Universe', false],
    ]);
  });
});

describe('the stops the rail lists where there is a web stop', () => {
  it('puts the web between other universes and your first stars: "Universe" is the web, and your stars are "First stars"', () => {
    expect(names('universe', OWN_WEB)).toEqual(['Other universes', 'Universe', 'First stars']);
    expect(railOf('universe', OWN_WEB).find((stop) => stop.current)?.stop).toBe('universe');
    expect(names('web', OWN_WEB)).toEqual(['Other universes', 'Universe', 'First stars']);
    expect(railOf('web', OWN_WEB).find((stop) => stop.current)?.stop).toBe('web');
    expect(railOf('outer', OWN_WEB).find((stop) => stop.current)?.stop).toBe('outer');
  });

  it('lists the star, planet and ground below it as before', () => {
    expect(names('star', OWN_WEB)).toEqual(['Other universes', 'Universe', 'First stars', 'Star']);
    expect(names('ground', OWN_WEB)).toEqual([
      'Other universes',
      'Universe',
      'First stars',
      'Star',
      'Planet',
      'Ground',
    ]);
  });

  it('is never listed, and never renames your stars, where there is none: a friend’s universe, or no star', () => {
    expect(names('universe', FRIEND)).toEqual(['Universe']);
    expect(names('universe', OWN)).toEqual(['Other universes', 'Universe']);
    expect(names('universe', { ...OWN, web: false })).toEqual(['Other universes', 'Universe']);
  });
});

describe('going to the web stop', () => {
  const sessionOf = () => ({ focus: jest.fn(() => true), land: jest.fn(() => true), up: jest.fn(() => true) });
  const switchOf = () => ({ enter: jest.fn(), leave: jest.fn(), enterWeb: jest.fn() });
  const universe = { kind: 'universe' } as UniverseView;
  const planet = { objectId: 'pla', parentId: 'sys' } as never;

  it('climbs to the whole universe and goes out to the web, from anywhere on your own map', () => {
    const session = sessionOf();
    const outer = switchOf();
    expect(goToStop(session, { kind: 'planet', planet, landed: false }, 'planet', 'web', outer)).toBe(true);
    expect(session.up).toHaveBeenCalledTimes(2);
    expect(outer.enterWeb).toHaveBeenCalledTimes(1);
    expect(outer.enter).not.toHaveBeenCalled();
  });

  it('goes to the web from the outer stop too, and to your first stars from either stop above them', () => {
    const outer = switchOf();
    expect(goToStop(sessionOf(), universe, 'outer', 'web', outer)).toBe(true);
    expect(outer.enterWeb).toHaveBeenCalledTimes(1);
    expect(goToStop(sessionOf(), universe, 'web', 'universe', outer)).toBe(true);
    expect(goToStop(sessionOf(), universe, 'outer', 'universe', outer)).toBe(true);
    expect(outer.leave).toHaveBeenCalledTimes(2);
  });

  it('goes past the rim from the web', () => {
    const outer = switchOf();
    expect(goToStop(sessionOf(), universe, 'web', 'outer', outer)).toBe(true);
    expect(outer.enter).toHaveBeenCalledTimes(1);
  });

  it('is nowhere to go on a screen that has none', () => {
    expect(goToStop(sessionOf(), universe, 'universe', 'web', null)).toBe(false);
    expect(goToStop(sessionOf(), universe, 'universe', 'web', { enter: jest.fn(), leave: jest.fn() })).toBe(false);
  });
});

describe('going to a stop', () => {
  const system = { objectId: 'sys' } as never;
  const planet = { objectId: 'pla', parentId: 'sys' } as never;
  const region = { objectId: 'reg' } as never;
  const views = {
    universe: { kind: 'universe' } as UniverseView,
    star: { kind: 'system', system } as UniverseView,
    planet: { kind: 'planet', planet, landed: false } as UniverseView,
    ground: { kind: 'planet', planet, landed: true } as UniverseView,
    region: { kind: 'planet', planet, landed: true, selectedRegion: region } as UniverseView,
  };
  const sessionOf = () => ({ focus: jest.fn(() => true), land: jest.fn(() => true), up: jest.fn(() => true) });
  const outerOf = (): OuterSwitch & { enter: jest.Mock; leave: jest.Mock } => ({ enter: jest.fn(), leave: jest.fn() });

  it('does nothing for the stop you are at', () => {
    const session = sessionOf();
    expect(goToStop(session, views.star, 'star', 'star', null)).toBe(false);
    expect(session.up).not.toHaveBeenCalled();
  });

  it('climbs to the whole universe a level at a time, so Back comes down the same way', () => {
    for (const [view, at, levels] of [
      [views.star, 'star', 1],
      [views.planet, 'planet', 2],
      [views.ground, 'ground', 2],
      [views.region, 'ground', 3],
    ] as const) {
      const session = sessionOf();
      expect(goToStop(session, view, at, 'universe', null)).toBe(true);
      expect(session.up).toHaveBeenCalledTimes(levels);
    }
  });

  it('goes past the rim from anywhere on your own map, and back to the universe from there', () => {
    const session = sessionOf();
    const outer = outerOf();
    expect(goToStop(session, views.planet, 'planet', 'outer', outer)).toBe(true);
    expect(session.up).toHaveBeenCalledTimes(2);
    expect(outer.enter).toHaveBeenCalledTimes(1);
    expect(goToStop(sessionOf(), views.universe, 'outer', 'universe', outer)).toBe(true);
    expect(outer.leave).toHaveBeenCalledTimes(1);
    expect(goToStop(sessionOf(), views.universe, 'universe', 'outer', null)).toBe(false);
  });

  it('goes up to the cluster or the supercluster of where you are, and nowhere where your stars have no groups', () => {
    for (const stop of ['cluster', 'supercluster'] as const) {
      const session = sessionOf();
      const enterGroup = jest.fn();
      expect(goToStop(session, views.star, 'star', stop, { ...outerOf(), enterGroup })).toBe(true);
      expect(session.up).toHaveBeenCalledTimes(1);
      expect(enterGroup).toHaveBeenCalledWith(stop);
      expect(goToStop(session, views.star, 'star', stop, outerOf())).toBe(false);
      expect(session.up).toHaveBeenCalledTimes(1);
    }
  });

  it('goes to the star or the planet you are in, and lands for the ground', () => {
    const session = sessionOf();
    goToStop(session, views.ground, 'ground', 'star', null);
    expect(session.focus).toHaveBeenLastCalledWith('sys');
    goToStop(session, views.region, 'ground', 'planet', null);
    expect(session.focus).toHaveBeenLastCalledWith('pla');
    goToStop(session, views.planet, 'planet', 'ground', null);
    expect(session.land).toHaveBeenCalledTimes(1);
  });
});

describe('a target kept clear of the rail', () => {
  const room = { width: 390, height: 844 };
  /** A column of two rows at the right edge, 44 tall each, the lower one a wide pill. */
  const rail: Box[] = [
    { x: 338, y: 278, width: 44, height: 44 },
    { x: 270, y: 322, width: 112, height: 44 },
  ];
  const overlaps = (at: { x: number; y: number }, size: number, box: Box) =>
    at.x - size / 2 < box.x + box.width &&
    at.x + size / 2 > box.x &&
    at.y - size / 2 < box.y + box.height &&
    at.y + size / 2 > box.y;

  it('stays where it is when it overlaps none of the boxes', () => {
    const at = { x: 100, y: 300 };
    expect(standClearOf(at, 48, rail, room)).toBe(at);
  });

  it('steps to the nearest side of the rail, leaving no overlap, and no further than that', () => {
    const at = { x: 330, y: 290 };
    const moved = standClearOf(at, 48, rail, room);
    for (const box of rail) expect(overlaps(moved, 48, box)).toBe(false);
    // The nearest way off: left of the dot's box (338 - 24 - 1) is cut off by the pill's; above the column is nearer.
    expect(Math.hypot(moved.x - at.x, moved.y - at.y)).toBeLessThan(48);
    expect(moved.x).toBeLessThanOrEqual(at.x);
  });

  it('never moves a target off the stage, and leaves one that fits nowhere where it is', () => {
    const wall: Box[] = [{ x: -10, y: -10, width: 410, height: 864 }];
    const at = { x: 200, y: 400 };
    expect(standClearOf(at, 48, wall, room)).toBe(at);
    const moved = standClearOf({ x: 380, y: 300 }, 48, rail, room);
    expect(moved.x).toBeGreaterThanOrEqual(24);
    expect(moved.x).toBeLessThanOrEqual(room.width - 24);
  });

  it('keeps every place of a crowd off the rail and every target at least its floor, in the same order', () => {
    const crowd = [
      { id: 'a', x: 345, y: 300, size: 48 },
      { id: 'b', x: 330, y: 340, size: 48 },
      { id: 'c', x: 120, y: 300, size: 48 },
    ];
    const placed = placeTargets(crowd, rail, room);
    expect(placed.map((box) => box.id)).toEqual(['a', 'b', 'c']);
    for (const box of placed) for (const mark of rail) expect(overlaps(box, box.size, mark)).toBe(false);
    for (const box of placed) expect(box.size).toBeGreaterThanOrEqual(24);
    // A place nowhere near it is not touched.
    expect(placed[2]).toEqual(crowd[2]);
  });

  it('never moves a target off the rail onto another target', () => {
    // Two places at the rail's edge: the first, moved off the dot's box, would stand on the second.
    const pair = [
      { id: 'a', x: 347, y: 305, size: 48 },
      { id: 'b', x: 326, y: 309, size: 48 },
    ];
    const placed = placeTargets(pair, rail, room);
    for (const box of placed) for (const mark of rail) expect(overlaps(box, box.size, mark)).toBe(false);
    const [first, second] = placed as [(typeof placed)[number], (typeof placed)[number]];
    const reach = (first.size + second.size) / 2;
    expect(Math.max(Math.abs(first.x - second.x), Math.abs(first.y - second.y))).toBeGreaterThanOrEqual(reach);
    for (const box of placed) {
      expect(box.x).toBeGreaterThanOrEqual(box.size / 2);
      expect(box.x).toBeLessThanOrEqual(room.width - box.size / 2);
    }
  });

  it('keeps a target clear of the boxes it is told to avoid, and falls back to the rail alone where nothing else fits', () => {
    const at = { x: 330, y: 290 };
    const beside: Box = { x: 280, y: 266, width: 48, height: 48 };
    const moved = standClearOf(at, 48, rail, room, [beside]);
    for (const box of [...rail, beside]) expect(overlaps(moved, 48, box)).toBe(false);
    // Boxes everywhere it could stand: it still leaves the rail.
    const crowded: Box[] = [{ x: 0, y: 0, width: 390, height: 844 }];
    const fallback = standClearOf(at, 48, rail, room, crowded);
    for (const box of rail) expect(overlaps(fallback, 48, box)).toBe(false);
  });
});

describe('the galaxy stop (#928)', () => {
  const GROUPED: RailReach = { ...OWN_WEB, groups: true };
  const IN = { ...GROUPED, galaxy: true };

  it('is listed only where the person is in a galaxy: never in a universe with none, a friend’s, or above one', () => {
    const everywhere = ['outer', 'web', 'supercluster', 'cluster', 'universe', 'star', 'planet', 'ground'] as const;
    for (const reach of [OWN, FRIEND, OWN_WEB, GROUPED, { ...GROUPED, galaxy: false }])
      for (const at of everywhere) expect(railOf(at, reach).some((stop) => stop.stop === 'galaxy')).toBe(false);
    // With the reach, only from the galaxy in.
    for (const at of ['outer', 'web', 'supercluster', 'cluster'] as const)
      expect(railOf(at, IN).some((stop) => stop.stop === 'galaxy')).toBe(false);
    for (const at of ['galaxy', 'star', 'planet'] as const)
      expect(railOf(at, IN).some((stop) => stop.stop === 'galaxy')).toBe(true);
  });

  it('lists, at a galaxy, the groups above it and itself current; and no ground at a planet of a galaxy’s star', () => {
    expect(railOf('galaxy', IN).map((stop) => [stop.name, stop.current])).toEqual([
      ['Other universes', false],
      ['Universe', false],
      ['Supercluster', false],
      ['Cluster', false],
      ['Galaxy', true],
    ]);
    expect(names('planet', { ...IN, ground: false })).toEqual([
      'Other universes',
      'Universe',
      'Supercluster',
      'Cluster',
      'Galaxy',
      'Star',
      'Planet',
    ]);
  });

  const system = { objectId: 'g', label: 'Machine learning' } as never;
  const topic = { objectId: 't', parentId: 'g', label: 'Training' } as never;
  const calls: string[] = [];
  const session = {
    focus: (id: string) => calls.push(`focus ${id}`) > 0,
    land: () => calls.push('land') > 0,
    up: () => calls.push('up') > 0,
  };
  const galaxy = { galaxies: new Set(['g']), heart: false };

  it('goes from a topic or a facet up to the galaxy, and to the star that is the topic itself', () => {
    calls.length = 0;
    const view = {
      kind: 'planet',
      planet: topic,
      landed: true,
      selectedRegion: { objectId: 'f' },
    } as never as UniverseView;
    expect(goToStop(session, view, 'planet', 'galaxy', null, galaxy)).toBe(true);
    expect(goToStop(session, view, 'planet', 'star', null, galaxy)).toBe(true);
    expect(calls).toEqual(['focus g', 'focus t']);
    // A facet is chosen by tapping it: the rail's "Planet" goes nowhere from a star of a galaxy.
    const star = { kind: 'planet', planet: topic, landed: false } as const;
    expect(goToStop(session, star, 'star', 'planet', null, galaxy)).toBe(false);
  });

  it('comes out of the heart by the rail’s Galaxy, and does nothing from the galaxy itself', () => {
    const left: string[] = [];
    const outer: OuterSwitch = { enter: () => undefined, leave: () => undefined, leaveHeart: () => left.push('heart') };
    const view = { kind: 'system', system } as const;
    expect(goToStop(session, view, 'galaxy', 'galaxy', outer, { ...galaxy, heart: true })).toBe(true);
    expect(left).toEqual(['heart']);
    // At the galaxy (not its heart) the same tap goes nowhere, and a switch with no way out of the heart does nothing.
    expect(goToStop(session, view, 'galaxy', 'galaxy', outer, galaxy)).toBe(false);
    expect(
      goToStop(
        session,
        view,
        'galaxy',
        'galaxy',
        { enter: () => undefined, leave: () => undefined },
        { ...galaxy, heart: true },
      ),
    ).toBe(false);
    // A system that is no galaxy has no heart to leave, whatever the flag says.
    expect(
      goToStop(session, { kind: 'system', system: { objectId: 'plain' } as never }, 'galaxy', 'galaxy', outer, {
        ...galaxy,
        heart: true,
      }),
    ).toBe(false);
    expect(goToStop(session, { kind: 'universe' }, 'cluster', 'galaxy', outer, galaxy)).toBe(false);
    expect(left).toEqual(['heart']);
  });

  it('is as it was without a galaxy: a planet’s "Star" goes to its system', () => {
    calls.length = 0;
    const view = { kind: 'planet', planet: topic, landed: false } as const;
    expect(goToStop(session, view, 'planet', 'star', null)).toBe(true);
    expect(calls).toEqual(['focus g']);
  });
});

describe('a target on the stage (#995)', () => {
  const room = { width: 390, height: 844 };
  const box = (x: number, y: number) => ({ x, y, size: 48 });
  it('is a tab stop where its centre is on the stage, edges included', () => {
    for (const [x, y] of [
      [195, 400],
      [0, 0],
      [390, 844],
    ] as const)
      expect(onStage(box(x, y), room)).toBe(true);
  });
  it('is one while any part of its box is on the stage, though its centre is off it', () => {
    for (const [x, y] of [
      [-20, 400],
      [410, 400],
      [195, -23],
      [195, 866],
    ] as const)
      expect(onStage(box(x, y), room)).toBe(true);
  });
  it('is none where its whole box is off a side', () => {
    for (const [x, y] of [
      [-25, 400],
      [415, 400],
      [195, -25],
      [195, 870],
      [195, 3000],
      [5000, -5000],
    ] as const)
      expect(onStage(box(x, y), room)).toBe(false);
  });
});
