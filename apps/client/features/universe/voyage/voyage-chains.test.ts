import type { Vec3 } from '../space/camera-rig';
import { webLookAt } from './web/web-look';
import {
  captionBelowGlobe,
  CAPTION_BELOW_GLOBE,
  chainOf,
  clusterStopDistance,
  superclusterStopDistance,
  focalOf,
  GLOBE_NAMED_FROM_PX,
  globeHold,
  increasing,
  OUTER_SCALE,
  outerDistance,
  peakOf,
  planetDistances,
  heartIdOf,
  UNIVERSE_ID,
  WEB_SPAN,
  WEB_SPAN_WITH_GROUPS,
  webDistance,
  webRadiusOf,
  type ChainPlaces,
  type ViewSize,
} from './voyage-chains';
import type { VoyageTarget } from './ladder';
import { homeRadiusFor } from './outer/friend-field';
import { galaxyDistances, SCALE_A } from './galaxy/galaxy-stops';

const size: ViewSize = { width: 390, height: 844 };

const planets = new Map<string, { position: Vec3; radius: number }>([
  ['p1', { position: [3, 0, 0], radius: 0.5 }],
  ['p2', { position: [-3, 0, 1], radius: 0.8 }],
]);
const places: ChainPlaces = {
  universeFocus: { kind: 'universe', center: { x: 7, z: -4.5 }, halfWidth: 16, halfDepth: 12 },
  systemFocus: (id) =>
    ['s1', 's2'].includes(id)
      ? { kind: 'system', systemId: id, center: { x: id === 's1' ? 0 : 14, z: 0 }, radius: 7.5 }
      : undefined,
  planetAt: (id) => planets.get(id),
};
const at = (stop: VoyageTarget['stop'], systemId: string | null, planetId: string | null = null): VoyageTarget => ({
  stop,
  systemId,
  planetId,
  regionId: null,
});

describe('the chain of a target', () => {
  it('lists places innermost first and ends in the universe', () => {
    expect(chainOf(at('universe', null), places, size).ids).toEqual([UNIVERSE_ID]);
    expect(chainOf(at('star', 's1'), places, size).ids).toEqual(['s1', UNIVERSE_ID]);
    expect(chainOf(at('planet', 's1', 'p1'), places, size).ids).toEqual(['p1', 's1', UNIVERSE_ID]);
  });

  it('grows strictly farther along the chain', () => {
    const { chain } = chainOf(at('planet', 's1', 'p1'), places, size);
    expect(chain).toHaveLength(3);
    expect(chain[1]!.distance).toBeGreaterThan(chain[0]!.distance);
    expect(chain[2]!.distance).toBeGreaterThan(chain[1]!.distance);
  });

  it('stands nearer on the ground than at the planet, and at the planet at its own link', () => {
    const planet = chainOf(at('planet', 's1', 'p1'), places, size);
    const ground = chainOf(at('ground', 's1', 'p1'), places, size);
    expect(ground.stopDistance).toBeLessThan(planet.stopDistance);
    expect(planet.stopDistance).toBe(planet.chain[0]!.distance);
    expect(planet.planetRadius).toBe(0.5);
  });

  it('ends the chain at the star when the scene does not hold the planet, and at the universe for an unknown star', () => {
    const lost = chainOf(at('planet', 's1', 'missing'), places, size);
    expect(lost.ids).toEqual(['s1', UNIVERSE_ID]);
    expect(lost.planetRadius).toBeNull();
    expect(chainOf(at('star', 'nowhere'), places, size).ids).toEqual([UNIVERSE_ID]);
  });
});

describe('the chain of the outer stop', () => {
  it('is the universe’s own link, stood at 3.3 times as far', () => {
    const universe = chainOf(at('universe', null), places, size);
    const outer = chainOf(at('outer', null), places, size);
    expect(OUTER_SCALE).toBe(3.3);
    expect(outer.ids).toEqual(universe.ids);
    expect(outer.chain).toEqual(universe.chain);
    expect(outer.stopDistance).toBeCloseTo(universe.chain[0]!.distance * 3.3, 9);
    expect(universe.stopDistance).toBe(universe.chain[0]!.distance);
  });

  it('stands farther on a wide screen, so the whole universe fits the bubble drawn round it', () => {
    const reach = 22;
    const whole: ChainPlaces = { ...places, wholeReach: reach };
    const desktop: ViewSize = { width: 1440, height: 900 };
    for (const view of [size, desktop, { width: 1012, height: 1046 }, { width: 320, height: 568 }]) {
      const outer = chainOf(at('outer', null), whole, view).stopDistance;
      const own = chainOf(at('universe', null), whole, view).stopDistance;
      expect(outer).toBeGreaterThanOrEqual(own * OUTER_SCALE - 1e-9);
      expect((reach * focalOf(view)) / outer).toBeLessThanOrEqual(homeRadiusFor(view) * 0.9 + 1e-9);
    }
    // 3.3 times the universe's own stop drew it wider than its bubble on a desktop: the fault this rule mends.
    const scaled = chainOf(at('universe', null), whole, desktop).stopDistance * OUTER_SCALE;
    expect((reach * focalOf(desktop)) / scaled).toBeGreaterThan(homeRadiusFor(desktop));
  });

  it('holds the universe and the stop beyond it on one chain, so a flight between them climbs no peak', () => {
    const universe = chainOf(at('universe', null), places, size);
    const outer = chainOf(at('outer', null), places, size);
    expect(peakOf(universe, outer)).toBeNull();
    expect(peakOf(outer, universe)).toBeNull();
  });
});

describe('the chain of the web stop', () => {
  const reach = 22;
  const withWeb: ChainPlaces = { ...places, wholeReach: reach, web: true };
  const phone: ViewSize = size;
  const desktop: ViewSize = { width: 1440, height: 900 };
  const views = [phone, desktop, { width: 1012, height: 1046 }, { width: 320, height: 568 }];

  it('is the universe’s own link, farther out, between the universe stop and the outer stop', () => {
    for (const view of views) {
      const universe = chainOf(at('universe', null), withWeb, view);
      const web = chainOf(at('web', null), withWeb, view);
      const outer = chainOf(at('outer', null), withWeb, view);
      expect(web.ids).toEqual(universe.ids);
      expect(web.chain).toEqual(universe.chain);
      expect(web.stopDistance).toBeGreaterThanOrEqual(universe.stopDistance * 2 - 1e-9);
      expect(outer.stopDistance).toBeGreaterThanOrEqual(web.stopDistance * OUTER_SCALE - 1e-9);
      expect(peakOf(universe, web)).toBeNull();
      expect(peakOf(web, outer)).toBeNull();
    }
  });

  it('is a web many times as wide as the stars, filling most of the width of a phone at the web stop', () => {
    expect(webRadiusOf(withWeb)).toBe(WEB_SPAN * reach);
    expect(WEB_SPAN).toBeGreaterThanOrEqual(4);
    const distance = chainOf(at('web', null), withWeb, phone).stopDistance;
    const radiusPx = (webRadiusOf(withWeb) * focalOf(phone)) / distance;
    expect(radiusPx).toBeGreaterThan(0.3 * phone.width);
    expect(radiusPx).toBeLessThanOrEqual(0.5 * phone.width);
    // A wide screen is held by its height, so the web is not wider than the stage is tall.
    const wide = (webRadiusOf(withWeb) * focalOf(desktop)) / chainOf(at('web', null), withWeb, desktop).stopDistance;
    expect(wide).toBeLessThanOrEqual(0.36 * desktop.height + 1e-9);
  });

  it('measures the outer stop from the web: the web fits the bubble drawn round it, and the universe is no longer the thing it holds', () => {
    for (const view of views) {
      const outer = chainOf(at('outer', null), withWeb, view).stopDistance;
      expect((webRadiusOf(withWeb) * focalOf(view)) / outer).toBeLessThanOrEqual(homeRadiusFor(view) * 0.9 + 1e-9);
    }
  });

  it('changes nothing where there is no web stop: the web target is the universe’s, and the outer stop as it was', () => {
    const plain: ChainPlaces = { ...places, wholeReach: reach };
    for (const view of views) {
      expect(chainOf(at('web', null), plain, view).stopDistance).toBe(
        chainOf(at('universe', null), plain, view).stopDistance,
      );
      const own = chainOf(at('universe', null), plain, view).stopDistance;
      expect(chainOf(at('outer', null), plain, view).stopDistance).toBe(
        Math.max(own * OUTER_SCALE, (reach * focalOf(view)) / (homeRadiusFor(view) * 0.9)),
      );
    }
  });

  it('never stands nearer than twice the universe stop', () => {
    const near: ChainPlaces = { ...withWeb, wholeReach: 0.01 };
    expect(webDistance(10, near, phone)).toBe(20);
  });
});

describe('making a chain increase', () => {
  it('lifts a link that is not at least 1.25 times the one before, and leaves the others', () => {
    const point: Vec3 = [0, 0, 0];
    const result = increasing([
      { distance: 10, point },
      { distance: 11, point },
      { distance: 100, point },
    ]);
    expect(result.map((link) => link.distance)).toEqual([10, 12.5, 100]);
  });
});

describe('the peak of a flight', () => {
  const from = (id: string, planetId: string | null = null) =>
    chainOf(at(planetId ? 'planet' : 'star', id, planetId), places, size);

  it('is null when one end is inside the other', () => {
    expect(peakOf(from('s1', 'p1'), from('s1'))).toBeNull();
    expect(peakOf(from('s1'), from('s1', 'p1'))).toBeNull();
  });

  it('is the shared star distance for two planets of one star', () => {
    const one = from('s1', 'p1');
    const two = from('s1', 'p2');
    expect(peakOf(one, two)).toBe(two.chain[1]!.distance);
  });

  it('is the whole universe distance for two stars', () => {
    const second = from('s2');
    expect(peakOf(from('s1'), second)).toBe(second.chain[1]!.distance);
  });
});

describe('the distances of a planet', () => {
  it('put the planet at 0.36 of the short side across in radius from orbit', () => {
    const radiusPx = (focalOf(size) * 0.5) / planetDistances(0.5, size).planet;
    expect(radiusPx).toBeCloseTo(0.36 * Math.min(size.width, 0.62 * size.height));
  });

  it('scale with the planet radius, and the ground is nearer than orbit', () => {
    const small = planetDistances(0.5, size);
    const big = planetDistances(1, size);
    expect(big.planet).toBeCloseTo(2 * small.planet);
    expect(big.ground).toBeCloseTo(2 * small.ground);
    expect(small.ground).toBeLessThan(small.planet);
  });
});

describe('the globe held for its caption on a short phone', () => {
  const phone = { width: 320, height: 490 };
  const { radiusPx: usual, centreY: centre } = globeHold(phone);
  const least = Math.min(usual, Math.max(0.6 * usual, GLOBE_NAMED_FROM_PX + 4));

  it('is the usual size and place with no room given, or room enough, and the 390 x 844 phone never changes', () => {
    expect(globeHold(size).radiusPx).toBeCloseTo(0.36 * Math.min(size.width, 0.62 * size.height));
    expect(globeHold(phone, { top: 60, bottom: centre + usual + 40 })).toEqual({ radiusPx: usual, centreY: centre });
    expect(planetDistances(0.5, size, null).planet).toBe(planetDistances(0.5, size).planet);
  });

  it('is the largest globe that fits under the header, raised only as far as it must be', () => {
    const tight = { top: 60, bottom: centre + usual - 20 };
    expect(globeHold(phone, tight).radiusPx).toBeCloseTo(usual);
    expect(globeHold(phone, tight).centreY).toBeCloseTo(centre - 20);
    const low = { top: centre - 30, bottom: centre + 40 };
    expect(globeHold(phone, low).radiusPx).toBeCloseTo(least);
    expect(globeHold(phone, low).centreY).toBeCloseTo(centre);
    const radiusPx = (focalOf(phone) * 0.5) / planetDistances(0.5, phone, low).planet;
    expect(radiusPx).toBeCloseTo(least);
  });

  it('changes continuously as the room narrows: no size it shrinks to and then grows back from', () => {
    let last = globeHold(phone, { top: 60, bottom: centre + usual }).radiusPx;
    for (let bottom = centre + usual; bottom > 60; bottom -= 2) {
      const now = globeHold(phone, { top: 60, bottom }).radiusPx;
      expect(now).toBeLessThanOrEqual(last + 1e-9);
      expect(last - now).toBeLessThanOrEqual(2 + 1e-9);
      last = now;
    }
  });

  it('is never so small that its regions lose their names', () => {
    expect(globeHold(phone, { top: 60, bottom: 90 }).radiusPx).toBeGreaterThanOrEqual(GLOBE_NAMED_FROM_PX);
    expect(globeHold(phone, { top: 200, bottom: 210 }).radiusPx).toBeGreaterThanOrEqual(GLOBE_NAMED_FROM_PX);
  });

  it('is raised, never above the header, when the least globe does not fit under its usual centre', () => {
    const held = globeHold(phone, { top: 20, bottom: centre + 10 });
    expect(held.radiusPx).toBeGreaterThanOrEqual(least - 1e-9);
    expect(held.centreY + held.radiusPx).toBeLessThanOrEqual(centre + 10 + 1e-9);
    expect(held.centreY - held.radiusPx).toBeGreaterThanOrEqual(20 - 1e-9);
    const cramped = globeHold(phone, { top: 60, bottom: 90 });
    expect(cramped.centreY - cramped.radiusPx).toBe(60);
  });
});

describe('the caption under a globe', () => {
  it('stands the prototype’s 30 points below the globe’s edge: 0.415 of the height down plus 0.36 of the short side', () => {
    const size = { width: 820 - 76, height: 1180 };
    const radius = 0.36 * Math.min(size.width, 0.62 * size.height);
    expect(captionBelowGlobe(size)).toBeCloseTo(0.415 * size.height + radius + CAPTION_BELOW_GLOBE);
    expect(captionBelowGlobe(size)).toBeGreaterThan(0.62 * size.height);
  });

  it('is under the old 0.62 of the height on a 390 x 844 phone, so that phone’s caption is where it was', () => {
    expect(captionBelowGlobe({ width: 390, height: 844 })).toBeLessThan(0.62 * 844);
  });

  it('puts the globe at the distance the prototype does: its radius on screen is 0.36 of the short side', () => {
    const phone = { width: 390, height: 844 };
    expect((focalOf(phone) * 0.5) / planetDistances(0.5, phone).planet).toBeCloseTo(0.36 * 390);
  });
});

describe('the chain of a universe whose stars have groups (#871)', () => {
  // CI fixture: s1 and s2 in clusters c1 and c2 of one supercluster S, and s3 in c3 of another supercluster T.
  const spots = new Map([
    ['S', { x: 0, z: 0, radius: 220 }],
    ['T', { x: 480, z: 0, radius: 220 }],
    ['c1', { x: 0, z: 0, radius: 36 }],
    ['c2', { x: 82, z: 0, radius: 36 }],
    ['c3', { x: 480, z: 0, radius: 36 }],
  ]);
  const member = new Map([
    ['s1', { cluster: 'c1', supercluster: 'S' }],
    ['s2', { cluster: 'c2', supercluster: 'S' }],
    ['s3', { cluster: 'c3', supercluster: 'T' }],
  ]);
  const grouped: ChainPlaces = {
    ...places,
    systemFocus: (id) =>
      ['s1', 's2', 's3'].includes(id)
        ? { kind: 'system', systemId: id, center: { x: id === 's1' ? 0 : id === 's2' ? 82 : 480, z: 0 }, radius: 4 }
        : undefined,
    groups: {
      of: (id) => member.get(id),
      superclusterOf: (id) => (id === 'c3' ? 'T' : id.startsWith('c') ? 'S' : undefined),
      spot: (id) => spots.get(id),
    },
  };
  const group = (stop: 'supercluster' | 'cluster', groupId: string): VoyageTarget => ({
    stop,
    groupId,
    systemId: null,
    planetId: null,
    regionId: null,
  });

  it('climbs from a star through its cluster and supercluster to the universe, each link farther', () => {
    const { ids, chain, stopDistance } = chainOf(at('planet', 's1', 'p1'), grouped, size);
    expect(ids).toEqual(['p1', 's1', 'c1', 'S', UNIVERSE_ID]);
    for (let link = 1; link < chain.length; link++)
      expect(chain[link]!.distance).toBeGreaterThan(chain[link - 1]!.distance);
    expect(stopDistance).toBe(chain[0]!.distance);
  });

  it('stands at a cluster and a supercluster at their own links, looking at their centres', () => {
    const cluster = chainOf(group('cluster', 'c2'), grouped, size);
    expect(cluster.ids).toEqual(['c2', 'S', UNIVERSE_ID]);
    expect(cluster.stopDistance).toBe(cluster.chain[0]!.distance);
    expect(cluster.chain[0]!.point[0]).toBeCloseTo(82);
    const supercluster = chainOf(group('supercluster', 'T'), grouped, size);
    expect(supercluster.ids).toEqual(['T', UNIVERSE_ID]);
    expect(supercluster.chain[0]!.point[0]).toBeCloseTo(480);
    expect(supercluster.stopDistance).toBeGreaterThan(cluster.stopDistance);
  });

  it('stands as far from every cluster, whatever it holds (size never shows how much was read)', () => {
    expect(chainOf(group('cluster', 'c1'), grouped, size).stopDistance).toBeCloseTo(
      chainOf(group('cluster', 'c3'), grouped, size).stopDistance,
    );
  });

  it('flies between two stars by the group they share', () => {
    const s1 = chainOf(at('star', 's1'), grouped, size);
    const s2 = chainOf(at('star', 's2'), grouped, size);
    const s3 = chainOf(at('star', 's3'), grouped, size);
    // Same supercluster: the flight climbs to it; different superclusters: to the universe.
    expect(peakOf(s1, s2)).toBe(s2.chain[s2.ids.indexOf('S')]!.distance);
    expect(peakOf(s1, s3)).toBe(s3.chain[s3.ids.indexOf(UNIVERSE_ID)]!.distance);
  });

  it('keeps a star no group holds yet, and a universe with no groups, as they were', () => {
    expect(
      chainOf(at('star', 's1'), { ...grouped, groups: { ...grouped.groups!, of: () => undefined } }, size).ids,
    ).toEqual(['s1', UNIVERSE_ID]);
    expect(chainOf(at('star', 's1'), places, size).ids).toEqual(['s1', UNIVERSE_ID]);
    // A group the read no longer holds falls back to the whole universe rather than to nothing.
    expect(chainOf(group('cluster', 'gone'), grouped, size).ids).toEqual([UNIVERSE_ID]);
  });
});

describe('the stops of a thin grouped universe (#871)', () => {
  // One supercluster holding one cluster holding one star: the universe's frame holds the supercluster's nominal disc (the
  // layout's rule), so the whole universe is never narrower than the group the camera stands in.
  const thin: ChainPlaces = {
    universeFocus: { kind: 'universe', center: { x: 0, z: 0 }, halfWidth: 220, halfDepth: 220 },
    wholeReach: 221,
    web: true,
    systemFocus: (id) =>
      id === 's1' ? { kind: 'system', systemId: id, center: { x: 0, z: 0 }, radius: 4 } : undefined,
    planetAt: () => undefined,
    groups: {
      of: (id) => (id === 's1' ? { cluster: 'c1', supercluster: 'S' } : undefined),
      superclusterOf: (id) => (id === 'c1' ? 'S' : undefined),
      spot: (id) => (id === 'S' ? { x: 0, z: 0, radius: 220 } : id === 'c1' ? { x: 0, z: 0, radius: 36 } : undefined),
    },
  };
  const group = (stop: 'supercluster' | 'cluster', groupId: string): VoyageTarget => ({
    stop,
    groupId,
    systemId: null,
    planetId: null,
    regionId: null,
  });

  it('stands cluster, then supercluster, then the web, then past the rim, each farther', () => {
    const cluster = chainOf(group('cluster', 'c1'), thin, size).stopDistance;
    const supercluster = chainOf(group('supercluster', 'S'), thin, size).stopDistance;
    const universe = chainOf(at('universe', null), thin, size).stopDistance;
    const web = chainOf(at('web', null), thin, size).stopDistance;
    const outer = chainOf(at('outer', null), thin, size).stopDistance;
    expect(cluster).toBeLessThan(supercluster);
    expect(supercluster).toBeLessThanOrEqual(universe);
    expect(universe).toBeLessThan(web);
    expect(web).toBeLessThan(outer);
    expect(outer).toBeCloseTo(outerDistance(universe, thin, size), 6);
  });

  it('draws every star whole at both group stops and none of the web', () => {
    const universe = chainOf(at('universe', null), thin, size).stopDistance;
    const web = chainOf(at('web', null), thin, size).stopDistance;
    for (const stop of [group('cluster', 'c1'), group('supercluster', 'S')]) {
      const look = webLookAt(chainOf(stop, thin, size).stopDistance / universe, web / universe);
      expect(look.bodies).toBe(1);
      expect(look.web).toBe(0);
    }
  });

  it('has a web WEB_SPAN_WITH_GROUPS times the reach, where an account without groups has WEB_SPAN times it', () => {
    expect(webRadiusOf(thin)).toBe(WEB_SPAN_WITH_GROUPS * 221);
    const { groups, ...plain } = thin;
    expect(groups).toBeDefined();
    expect(webRadiusOf(plain)).toBe(WEB_SPAN * 221);
  });

  it('stands a supercluster where its chain puts the camera, the same for every supercluster', () => {
    expect(superclusterStopDistance(size)).toBeCloseTo(chainOf(group('supercluster', 'S'), thin, size).stopDistance, 6);
    expect(superclusterStopDistance(size)).toBeGreaterThan(clusterStopDistance(size));
  });

  it('stands a cluster where the camera is when the supercluster layer is whole', () => {
    expect(clusterStopDistance(size)).toBeCloseTo(chainOf(group('cluster', 'c1'), thin, size).stopDistance, 6);
  });
});

describe('the chain of a galaxy (#928)', () => {
  // s1 is a galaxy of the grouped fixture's cluster c1: its topic t1 is a star at a slot, its facet f1 a planet by that star.
  const spots = new Map([
    ['S', { x: 0, z: 0, radius: 220 }],
    ['c1', { x: 0, z: 0, radius: 36 }],
  ]);
  const withGalaxy: ChainPlaces = {
    ...places,
    systemFocus: (id) =>
      ['s1', 's2'].includes(id)
        ? { kind: 'system', systemId: id, center: { x: id === 's1' ? 0 : 14, z: 0 }, radius: 7.5 }
        : undefined,
    groups: {
      of: (id) => (id === 's1' || id === 's2' ? { cluster: 'c1', supercluster: 'S' } : undefined),
      superclusterOf: () => 'S',
      spot: (id) => spots.get(id),
    },
    galaxies: {
      has: (id) => id === 's1',
      distances: (view) => galaxyDistances(SCALE_A, view),
      star: (id, topic) => (id === 's1' && topic === 't1' ? [1.5, 0.1, -2] : undefined),
      planet: (id, topic, facet) => (id === 's1' && topic === 't1' && facet === 'f1' ? [1.6, 0.1, -2.1] : undefined),
      planetRadius: 0.03,
    },
  };
  const stops = galaxyDistances(SCALE_A, size);
  const galaxy = (patch: Partial<VoyageTarget>): VoyageTarget => ({
    stop: 'galaxy',
    systemId: 's1',
    planetId: null,
    regionId: null,
    ...patch,
  });

  it('stands at the galaxy, then its heart, its star and its planet, each nearer and each inside the one before', () => {
    const whole = chainOf(galaxy({}), withGalaxy, size);
    expect(whole.ids).toEqual(['s1', 'c1', 'S', UNIVERSE_ID]);
    expect(whole.stopDistance).toBe(stops.galaxy);
    const heart = chainOf(galaxy({ heart: true }), withGalaxy, size);
    expect(heart.ids).toEqual([heartIdOf('s1'), 's1', 'c1', 'S', UNIVERSE_ID]);
    expect(heart.stopDistance).toBe(stops.heart);
    const star = chainOf(galaxy({ stop: 'star', planetId: 't1' }), withGalaxy, size);
    expect(star.ids).toEqual(['t1', 's1', 'c1', 'S', UNIVERSE_ID]);
    expect(star.stopDistance).toBe(stops.star);
    expect(star.chain[0]!.point).toEqual([1.5, 0.1, -2]);
    const planet = chainOf(galaxy({ stop: 'planet', planetId: 't1', regionId: 'f1' }), withGalaxy, size);
    expect(planet.ids).toEqual(['f1', 't1', 's1', 'c1', 'S', UNIVERSE_ID]);
    expect(planet.stopDistance).toBe(stops.planet);
    expect(planet.planetRadius).toBe(0.03);
    expect(stops.heart).toBeLessThan(stops.galaxy);
    expect(stops.planet).toBeLessThan(stops.star);
    expect(stops.star).toBeLessThan(stops.galaxy);
  });

  it('puts the galaxy’s own link between its star’s and its cluster’s, and every link farther than the one before', () => {
    const star = chainOf(galaxy({ stop: 'star', planetId: 't1' }), withGalaxy, size);
    expect(star.chain).toHaveLength(5);
    for (let link = 1; link < star.chain.length; link++)
      expect(star.chain[link]!.distance).toBeGreaterThan(star.chain[link - 1]!.distance);
    // The galaxy looks at where its system stood.
    expect(star.chain[1]!.point[0]).toBeCloseTo(0);
    expect(star.chain[1]!.distance).toBe(stops.galaxy);
  });

  it('flies between two stars, or a star and the heart, by the galaxy, and between two planets of a star by the star', () => {
    const a = chainOf(galaxy({ stop: 'star', planetId: 't1' }), withGalaxy, size);
    const other = chainOf(
      galaxy({ stop: 'star', planetId: 't2' }),
      { ...withGalaxy, galaxies: { ...withGalaxy.galaxies!, star: () => [-2, 0, 1] } },
      size,
    );
    const heart = chainOf(galaxy({ heart: true }), withGalaxy, size);
    expect(peakOf(a, other)).toBe(other.chain[other.ids.indexOf('s1')]!.distance);
    expect(peakOf(a, heart)).toBe(heart.chain[heart.ids.indexOf('s1')]!.distance);
    // The galaxy holds its star, the star its planet: neither flight climbs.
    expect(peakOf(chainOf(galaxy({}), withGalaxy, size), a)).toBeNull();
    const f1 = chainOf(galaxy({ stop: 'planet', planetId: 't1', regionId: 'f1' }), withGalaxy, size);
    expect(peakOf(a, f1)).toBeNull();
  });

  it('leaves every other place as it was: a star that is no galaxy, and a universe with none', () => {
    const without: ChainPlaces = { ...withGalaxy, galaxies: undefined } as ChainPlaces;
    expect(chainOf(at('star', 's2'), withGalaxy, size)).toEqual(chainOf(at('star', 's2'), without, size));
    expect(chainOf(at('planet', 's2', 'p1'), withGalaxy, size)).toEqual(
      chainOf(at('planet', 's2', 'p1'), without, size),
    );
    expect(chainOf(at('universe', null), withGalaxy, size)).toEqual(chainOf(at('universe', null), without, size));
  });
});
