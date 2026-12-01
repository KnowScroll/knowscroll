import type { Vec3 } from '../space/camera-rig';
import {
  captionBelowGlobe,
  CAPTION_BELOW_GLOBE,
  chainOf,
  focalOf,
  GLOBE_NAMED_FROM_PX,
  globeHold,
  increasing,
  OUTER_SCALE,
  peakOf,
  planetDistances,
  UNIVERSE_ID,
  WEB_SPAN,
  webDistance,
  webRadiusOf,
  type ChainPlaces,
  type ViewSize,
} from './voyage-chains';
import type { VoyageTarget } from './ladder';
import { homeRadiusFor } from './outer/friend-field';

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
