import { buildGlobe, chartWorld } from '@knowscroll/scene-core';
import * as THREE from 'three';
import { paletteOf } from '../planet/planet-palette';
import { buildSpace, type BuiltSpace } from '../space/scene/build-scene';
import { SAMPLE_SPACE, type SpaceDefinition } from '../space/space-definition';
import { projectAnchors } from '../space/space-anchors';
import { ALPHA_DIM, ALPHA_FULL } from './groups/group-layer';
import { placeGroups } from './groups/group-layout';
import { indexGroups, type GroupsRead } from './groups/group-view';
import { STAND_APART_GAP } from './stand-apart';
import { stationSize } from './station-look';
import type { VoyageTarget } from './ladder';
import { chainOf, type ChainPlaces } from './voyage-chains';
import type {
  FallHold,
  GalaxyFallRun,
  GalaxyMomentRun,
  VoyageControl,
  VoyageFrame,
  VoyageGalaxies,
  VoyagePlanet,
} from './voyage-control';
import { galaxyWorldsOf } from './galaxy/galaxy-data';
import { createMomentState, momentAt, MOMENT_TAIL, planMoment, type MomentState } from './galaxy/galaxy-moment';
import { starSlot } from './galaxy/galaxy-shape';
import { formerStarDistance, SCALE_A } from './galaxy/galaxy-stops';
import { orbitSpeedOf } from '../space/space-definition';
import { createVoyageDriver } from './voyage-driver';
import { NO_SYSTEM } from './web/web-bodies';
import { labelPoints } from './world-texture';

const size = { width: 390, height: 844 };
const base = SAMPLE_SPACE.systems[0]!;
const second = {
  ...base,
  id: 'second-system',
  position: { x: 14, z: -9 },
  planets: base.planets.map((planet) => ({ ...planet, id: `second-${planet.id}` })),
};
const definition: SpaceDefinition = { ...SAMPLE_SPACE, systems: [base, second] };
const PLANET = 'sample-planet-one';

const sites = [0, 2, 3, 5, 8];
const world = buildGlobe({ seed: '1234567890abcdef1234567890abcdef', type: 'lush', variant: 0, siteCount: 12 });
const chart = chartWorld(
  world,
  sites.map((site) => ({ objectId: `region-${site}`, site })),
);
const voyagePlanet: VoyagePlanet = {
  key: 'p1',
  planetId: PLANET,
  world,
  chart,
  palette: paletteOf('lush', 0),
  labels: labelPoints(chart),
  names: new Map(sites.map((site) => [`region-${site}`, `Region ${site}`])),
  landmarks: [],
};

const target = (stop: VoyageTarget['stop'], systemId: string | null, planetId: string | null = null): VoyageTarget => ({
  stop,
  systemId,
  planetId,
  regionId: null,
});

/** A driver over a real scene, stepped frame by frame at 30 a second. */
function rig(
  initial: VoyageTarget,
  scene: SpaceDefinition = definition,
  options: { web?: boolean; galaxyWorlds?: VoyageGalaxies } = {},
) {
  const built = buildSpace(scene, size.width / size.height, 1);
  const showOnly: (string | null)[] = [];
  /** The share every frame stepped the other systems back by (`dimSystems`). */
  const dims: number[] = [];
  const lights: [string, number][] = [];
  const space: BuiltSpace = {
    ...built,
    dimSystems: (share, keep) => {
      dims.push(share);
      built.dimSystems(share, keep);
    },
    showOnly: (id) => {
      showOnly.push(id);
      built.showOnly(id);
    },
    light: (id, share) => {
      lights.push([id, share]);
      built.light(id, share);
    },
  };
  const frames: VoyageFrame[] = [];
  const control: VoyageControl = {
    target: initial,
    turn: { x: 0, y: 0 },
    planet: null,
    siblings: [],
    reducedMotion: false,
    universeFocus: { kind: 'universe', center: { x: 7, z: -4.5 }, halfWidth: 16, halfDepth: 12 },
    systemFocus: (id) => {
      const system = scene.systems.find((candidate) => candidate.id === id);
      return system && { kind: 'system', systemId: id, center: system.position, radius: 7.5 };
    },
    lean: { x: 0, y: 0 },
    zoom: null,
    skips: 0,
    ...(options.web === true ? { web: true } : {}),
    ...(options.galaxyWorlds === undefined ? {} : { galaxyWorlds: options.galaxyWorlds }),
    afterFrame: (frame) => {
      frames.push(frame);
      return null;
    },
  };
  const places: ChainPlaces = {
    ...control,
    planetAt: (id) => {
      const body = built.script.planet(id);
      return body && { position: body.object.getWorldPosition(new THREE.Vector3()).toArray(), radius: body.radius };
    },
  };
  const compileAsync = jest.fn(() => Promise.resolve());
  const renderer = {
    autoClear: true,
    info: { programs: [] },
    clearDepth() {},
    render() {},
    compileAsync,
  } as unknown as THREE.WebGLRenderer;
  const driver = createVoyageDriver(control);
  driver.attach(space);
  let t = 0;
  let distance = 0;
  const step = () => {
    t += 1 / 30;
    const pose = driver.pose(t, space, size);
    built.setCamera(pose);
    built.camera.updateMatrixWorld();
    driver.render(renderer, size);
    const [p, a] = [pose.position, pose.target];
    distance = Math.hypot(p[0] - a[0], p[1] - a[1], p[2] - a[2]);
    return distance;
  };
  /** Steps until the flight is over (at most `limit` seconds), returning every frame's distance. */
  const settle = (limit = 12) => {
    const distances: number[] = [];
    for (let i = 0; i < limit * 30; i += 1) {
      distances.push(step());
      if (!frames[frames.length - 1]!.flying) break;
    }
    return distances;
  };
  return {
    built,
    space,
    control,
    driver,
    frames,
    showOnly,
    dims,
    lights,
    renderer,
    compileAsync,
    step,
    settle,
    stopDistance: (to: VoyageTarget) => chainOf(to, places, size).stopDistance,
    last: () => frames[frames.length - 1]!,
    bodyVisible: (id: string) => built.script.planet(id)?.object.visible,
  };
}

beforeEach(() => {
  let clock = 0;
  jest.spyOn(performance, 'now').mockImplementation(() => (clock += 0.05));
});
afterEach(() => jest.restoreAllMocks());

describe('the light on a place a finger is on', () => {
  const lastShare = (lights: readonly [string, number][], id: string): number | undefined =>
    [...lights].reverse().find(([lit]) => lit === id)?.[1];

  it('eases a touched planet’s light up, and back down when the finger lifts, telling the scene each frame', () => {
    const { control, step, lights } = rig(target('star', base.id));
    for (let i = 0; i < 3; i += 1) step();
    expect(lights).toEqual([]);
    control.lit = PLANET;
    step();
    const first = lastShare(lights, PLANET)!;
    expect(first).toBeGreaterThan(0);
    expect(first).toBeLessThan(1);
    for (let i = 0; i < 30; i += 1) step();
    expect(lastShare(lights, PLANET)).toBeGreaterThan(0.99);
    control.lit = null;
    for (let i = 0; i < 60; i += 1) step();
    expect(lastShare(lights, PLANET)).toBe(0);
  });

  it('is lit at once under reduced motion, and dark at once', () => {
    const { control, step, lights } = rig(target('star', base.id));
    control.reducedMotion = true;
    step();
    control.lit = base.id;
    step();
    expect(lastShare(lights, base.id)).toBe(1);
    control.lit = null;
    step();
    expect(lastShare(lights, base.id)).toBe(0);
  });

  it('lights the star’s sun glow and a planet’s halo in the scene it is told of', () => {
    const { control, step, built } = rig(target('star', base.id));
    const sunGlow = (): number => {
      const sun = built.anchors.find((anchor) => anchor.id === base.id)!.object;
      return (sun.children.find((child) => (child as THREE.Sprite).isSprite) as THREE.Sprite).material.opacity;
    };
    const before = sunGlow();
    control.lit = base.id;
    for (let i = 0; i < 30; i += 1) step();
    expect(sunGlow()).toBeGreaterThan(before);
    control.lit = null;
    for (let i = 0; i < 60; i += 1) step();
    expect(sunGlow()).toBeCloseTo(before, 6);
  });
});

describe('the voyage driver camera', () => {
  it('cuts straight to the stop of the first target, with no flight', () => {
    const r = rig(target('star', base.id));
    expect(r.step()).toBeCloseTo(r.stopDistance(target('star', base.id)));
    expect(r.last().flying).toBe(false);
  });

  it('flies to a new target, reporting the flight, and rests at the stop of that target', () => {
    const r = rig(target('universe', null));
    r.step();
    r.control.target = target('star', base.id);
    r.step();
    expect(r.last().flying).toBe(true);
    const distances = r.settle();
    expect(distances.length).toBeGreaterThan(10);
    expect(r.last().flying).toBe(false);
    expect(r.step()).toBeCloseTo(r.stopDistance(target('star', base.id)));
  });

  it('ends the flight under way when the person skips it: the next frame is at rest at the stop', () => {
    const r = rig(target('universe', null));
    r.step();
    r.control.target = target('star', base.id);
    r.step();
    r.step();
    expect(r.last().flying).toBe(true);
    r.control.skips += 1;
    expect(r.step()).toBeCloseTo(r.stopDistance(target('star', base.id)));
    expect(r.last().flying).toBe(false);
  });

  it('cuts at once to a new target under reduced motion', () => {
    const r = rig(target('universe', null));
    r.step();
    r.control.reducedMotion = true;
    r.control.target = target('star', base.id);
    expect(r.step()).toBeCloseTo(r.stopDistance(target('star', base.id)));
    expect(r.last().flying).toBe(false);
  });

  it('climbs on a flight between two stars, higher than either end', () => {
    const r = rig(target('star', base.id));
    r.step();
    r.control.target = target('star', second.id);
    const distances = [r.step(), ...r.settle()];
    expect(Math.max(...distances)).toBeGreaterThan(r.stopDistance(target('star', base.id)));
    expect(Math.max(...distances)).toBeGreaterThan(r.stopDistance(target('star', second.id)));
  });
});

describe('the room under a globe changing at rest', () => {
  const planetId = () => base.planets[0]!.id;
  const restAfter = (r: ReturnType<typeof rig>, steps: number) => {
    let distance = 0;
    for (let n = 0; n < steps; n += 1) distance = r.step();
    return distance;
  };

  it('eases the camera back to hold a smaller globe, never jumping, and holds it there', () => {
    const r = rig(target('planet', base.id, planetId()));
    const before = restAfter(r, 3);
    r.control.globeRoom = { top: 0.415 * size.height - 30, bottom: 0.415 * size.height + 40 };
    const first = r.step();
    const settled = restAfter(r, 120);
    expect(settled).toBeGreaterThan(before * 1.2);
    expect(first).toBeGreaterThan(before);
    expect(first - before).toBeLessThan((settled - before) * 0.5);
    expect(r.step()).toBeCloseTo(settled);
  });

  const globeY = (r: ReturnType<typeof rig>) => {
    const point = r.built.script.planet(planetId())!.object.getWorldPosition(new THREE.Vector3());
    return (-point.project(r.built.camera).y * 0.5 + 0.5) * size.height;
  };

  it('opens on a planet with the globe already raised and held: no drift up after the first frame', () => {
    const r = rig(target('planet', base.id, planetId()));
    r.control.globeRoom = { top: 100, bottom: 0.415 * size.height - 20 };
    r.step();
    const first = globeY(r);
    restAfter(r, 60);
    expect(first).toBeLessThan(0.415 * size.height - 40);
    expect(Math.abs(globeY(r) - first)).toBeLessThan(2);
  });

  it('eases into a room that changed during the flight once it lands, never jumping on arrival', () => {
    const r = rig(target('star', base.id));
    restAfter(r, 3);
    r.control.target = target('planet', base.id, planetId());
    r.step();
    expect(r.last().flying).toBe(true);
    r.control.globeRoom = { top: 0.415 * size.height - 30, bottom: 0.415 * size.height + 40 };
    const flown = r.settle();
    const landed = flown[flown.length - 1]!;
    const next = r.step();
    const settled = restAfter(r, 120);
    expect(settled).toBeGreaterThan(landed * 1.2);
    expect(next - landed).toBeLessThan((settled - landed) * 0.5);
  });

  it('cuts to it under reduced motion, where there is no ease', () => {
    const r = rig(target('planet', base.id, planetId()));
    r.control.reducedMotion = true;
    const before = restAfter(r, 3);
    r.control.globeRoom = { top: 0.415 * size.height - 30, bottom: 0.415 * size.height + 40 };
    const first = r.step();
    expect(first).toBeGreaterThan(before * 1.2);
    expect(r.step()).toBeCloseTo(first);
  });
});

describe('where the whole universe is on screen', () => {
  it('is reported with the field not yet in at the universe stop, and wholly in at the outer stop', () => {
    const r = rig(target('universe', null));
    r.step();
    expect(r.last().universe).toMatchObject({ fade: 0 });
    // Seen from straight on the middle of the view, a little above the middle, as the stop holds it.
    expect(r.last().universe!.x).toBeCloseTo(size.width / 2, 0);
    expect(r.last().universe!.y).toBeCloseTo(size.height * 0.455, 0);
    r.control.target = target('outer', null);
    r.settle();
    r.step();
    expect(r.last().universe!.fade).toBe(1);
    expect(r.last().universe!.y).toBeCloseTo(size.height * 0.486, 0);
  });

  it('fades the friends in as a flight goes out past the universe and out as it comes back, ending exactly at 0 and 1', () => {
    const r = rig(target('universe', null));
    r.step();
    r.control.target = target('outer', null);
    const fades: number[] = [];
    for (let i = 0; i < 12 * 30; i += 1) {
      r.step();
      fades.push(r.last().universe!.fade);
      if (!r.last().flying) break;
    }
    expect(fades[0]).toBeLessThan(0.05);
    expect(fades[fades.length - 1]).toBe(1);
    for (let i = 1; i < fades.length; i += 1) expect(fades[i]!).toBeGreaterThanOrEqual(fades[i - 1]! - 1e-9);
    r.control.target = target('universe', null);
    const back: number[] = [];
    for (let i = 0; i < 12 * 30; i += 1) {
      r.step();
      back.push(r.last().universe!.fade);
      if (!r.last().flying) break;
    }
    expect(back[0]!).toBeGreaterThan(0.5);
    expect(back[back.length - 1]).toBe(0);
    for (let i = 1; i < back.length; i += 1) expect(back[i]!).toBeLessThanOrEqual(back[i - 1]! + 1e-9);
  });

  it('is as big as the universe fits the screen at its own stop, and a third as big from the outer stop', () => {
    const r = rig(target('universe', null));
    r.step();
    const near = r.last().universe!.radiusPx;
    r.control.target = target('outer', null);
    r.settle();
    r.step();
    expect(r.last().universe!.radiusPx).toBeCloseTo(near / 3.3, 3);
  });

  it('moves with the lean, so the field follows the 3D universe', () => {
    const r = rig(target('outer', null));
    r.step();
    const rest = r.last().universe!;
    r.control.lean = { x: 40, y: -25 };
    r.step();
    // The view leans toward the right and down: what it looks at slides left and up (see the sign note in the controller).
    expect(r.last().universe!.x).toBeCloseTo(rest.x - 40, 0);
    expect(r.last().universe!.y).toBeCloseTo(rest.y + 25, 0);
  });

  it('is null from a star in, and while a flight to a star has left the universe it is still reported until it lands', () => {
    const r = rig(target('star', base.id));
    r.step();
    expect(r.last().universe).toBeNull();
    r.control.target = target('universe', null);
    r.step();
    expect(r.last().universe).not.toBeNull();
    r.settle();
    r.control.target = target('star', base.id);
    r.step();
    expect(r.last().universe).not.toBeNull();
    r.settle();
    r.step();
    expect(r.last().universe).toBeNull();
  });
});

describe("a fall into the stop (a friend's Universe after the crossing film)", () => {
  const universe = target('universe', null);
  /** Frames of a fall, the first one included, until it lands. */
  const fall = (r: ReturnType<typeof rig>) => [r.step(), ...r.settle()];

  it('starts seven times out on the first frame it is asked for, with no ship, and lands at the stop', () => {
    const r = rig(universe);
    r.control.fallIn = { id: 1, fromScale: 7, again: false };
    const distances = fall(r);
    expect(distances[0]! / r.stopDistance(universe)).toBeCloseTo(7, 0);
    expect(r.frames[0]!.flying).toBe(true);
    expect(r.last().flying).toBe(false);
    expect(r.step()).toBeCloseTo(r.stopDistance(universe));
  });

  it("takes the prototype's 1.6 s the first time and about 0.9 s after", () => {
    const first = rig(universe);
    first.control.fallIn = { id: 1, fromScale: 7, again: false };
    const again = rig(universe);
    again.control.fallIn = { id: 1, fromScale: 7, again: true };
    // Frames at 30 a second, within two frames of 0.9 + 0.36 ln 7 (and of 0.55 of it).
    expect(Math.abs(fall(first).length - 1.6 * 30)).toBeLessThanOrEqual(2);
    expect(Math.abs(fall(again).length - 0.88 * 30)).toBeLessThanOrEqual(2);
  });

  it('falls once for each id, from a stage at rest too', () => {
    const r = rig(universe);
    r.step();
    r.control.fallIn = { id: 1, fromScale: 7, again: false };
    fall(r);
    r.step();
    expect(r.last().flying).toBe(false);
    r.control.fallIn = { id: 2, fromScale: 7, again: true };
    r.step();
    expect(r.last().flying).toBe(true);
  });

  it('makes no fall under reduced motion, and none later for that id', () => {
    const r = rig(universe);
    r.control.reducedMotion = true;
    r.control.fallIn = { id: 1, fromScale: 7, again: false };
    expect(r.step()).toBeCloseTo(r.stopDistance(universe));
    expect(r.last().flying).toBe(false);
    r.control.reducedMotion = false;
    r.step();
    expect(r.last().flying).toBe(false);
  });
});

describe('a pinch', () => {
  it('moves the camera with the fingers, toward the place under them, and eases back when let go short of a stop', () => {
    const r = rig(target('universe', null));
    r.step();
    const atRest = r.step();
    const restAim = r.driver.pose(0, r.space, size).target;
    r.control.zoom = { scale: 0.6, toward: second.id };
    const pinched = r.step();
    expect(pinched).toBeCloseTo(atRest * 0.6);
    // Pinched past the step (1 / 1.4), the camera aims at the second star, not at the middle of the universe.
    const starAim = chainOf(target('star', second.id), { ...r.control, planetAt: () => undefined }, size).chain[0]!
      .point;
    const aim = r.driver.pose(0, r.space, size).target;
    expect(Math.hypot(aim[0] - starAim[0], aim[2] - starAim[2])).toBeLessThan(
      Math.hypot(restAim[0] - starAim[0], restAim[2] - starAim[2]) / 4,
    );
    r.control.zoom = null;
    const first = r.step();
    r.step();
    const third = r.step();
    expect(first).toBeGreaterThan(pinched);
    expect(third).toBeGreaterThan(first);
    for (let i = 0; i < 90; i += 1) r.step();
    expect(r.step()).toBeCloseTo(atRest, 1);
    expect(r.last().flying).toBe(false);
  });

  it('hands the flight it asks for the distance it left the camera at, and that flight is quicker', () => {
    // The screen lets go of the pinch in the same moment it changes place, as the controller does.
    const pinchedRig = rig(target('universe', null));
    pinchedRig.step();
    pinchedRig.control.zoom = { scale: 0.6, toward: second.id };
    const pinched = pinchedRig.step();
    pinchedRig.control.target = target('star', second.id);
    pinchedRig.control.zoom = null;
    const first = pinchedRig.step();
    expect(Math.abs(first - pinched) / pinched).toBeLessThan(0.1);
    const quick = pinchedRig.settle().length;

    // The same flight from about the same place, asked for a moment after the pinch let go: an ordinary one.
    const plainRig = rig(target('universe', null));
    plainRig.step();
    plainRig.control.zoom = { scale: 0.6, toward: second.id };
    plainRig.step();
    plainRig.control.zoom = null;
    plainRig.step();
    plainRig.step();
    plainRig.control.target = target('star', second.id);
    const ordinary = plainRig.settle().length;
    expect(quick).toBeLessThan(ordinary * 0.8);
  });

  it('keeps a star alone however far the fingers pinch out from it, so a shaking finger never flickers the sky', () => {
    const r = rig(target('star', base.id));
    r.step();
    for (const scale of [1.25, 1.35, 1.28, 1.36, 2, 2.9, 1.1]) {
      r.control.zoom = { scale, toward: null };
      r.step();
    }
    r.control.zoom = null;
    for (let i = 0; i < 30; i += 1) r.step();
    expect(new Set(r.showOnly)).toEqual(new Set([base.id]));
  });

  it('hurries a flight under way while two fingers hold the camera, then eases to where they are with no jump', () => {
    const plain = rig(target('universe', null));
    plain.step();
    plain.control.target = target('star', base.id);
    const ordinary = plain.settle().length;

    const r = rig(target('universe', null));
    r.step();
    r.control.target = target('star', base.id);
    r.step();
    r.step();
    // Two fingers come down mid-flight and close: they ask for the camera 1.3 times farther out than the stop.
    r.control.zoom = { scale: 1.3, toward: null };
    const flown = r.settle();
    expect(flown.length + 2).toBeLessThan(ordinary * 0.6);
    const stop = r.stopDistance(target('star', base.id));
    expect(flown[flown.length - 1]).toBeCloseTo(stop, 1);
    // Landed: the camera goes out to the fingers over a few frames, never in one.
    let previous = flown[flown.length - 1]!;
    for (let i = 0; i < 20; i += 1) {
      const now = r.step();
      expect(Math.abs(now - previous) / previous).toBeLessThan(0.1);
      previous = now;
    }
    expect(previous).toBeCloseTo(stop * 1.3, 0);
  });

  it('never takes the camera inside a planet', () => {
    const r = rig(target('ground', base.id, PLANET));
    r.control.zoom = { scale: 0.05, toward: null };
    r.step();
    const body = r.built.script.planet(PLANET)!;
    const centre = body.object.getWorldPosition(new THREE.Vector3());
    const pose = r.driver.pose(r.frames.length / 30 + 1 / 30, r.space, size);
    expect(new THREE.Vector3(...pose.position).distanceTo(centre)).toBeGreaterThan(body.radius);
  });
});

describe('the globe of a planet', () => {
  it('takes over near the planet, then gives the painted planet back when the camera leaves', () => {
    const r = rig(target('star', base.id));
    r.step();
    expect(r.driver.anchors(r.space, size)).toEqual([]);
    r.control.target = target('planet', base.id, PLANET);
    r.control.planet = voyagePlanet;
    r.control.siblings = ['sample-planet-one', 'sample-planet-two'];
    r.settle();
    r.step();
    const anchors = r.driver.anchors(r.space, size);
    expect(anchors.length).toBeGreaterThan(0);
    expect(anchors.every((anchor) => anchor.kind === 'region')).toBe(true);
    expect(r.bodyVisible(PLANET)).toBe(false);
    expect(r.last().globe).not.toBeNull();

    r.control.target = target('universe', null);
    r.control.planet = null;
    r.settle();
    r.step();
    expect(r.bodyVisible(PLANET)).toBe(true);
    expect(r.driver.anchors(r.space, size)).toEqual([]);
  });
});

describe('the pennants of a planet', () => {
  it('gives each landmark back as an anchor on the globe, beside the regions, and none once the camera leaves', () => {
    const r = rig(target('star', base.id));
    r.step();
    r.control.target = target('planet', base.id, PLANET);
    r.control.planet = {
      ...voyagePlanet,
      landmarks: [
        { key: 'gold-1', tier: 'gold', x: voyagePlanet.labels[0]!.x, lat: voyagePlanet.labels[0]!.lat },
        { key: 'plain-1', tier: 'plain', x: voyagePlanet.labels[0]!.x + 240, lat: 0 },
      ],
    };
    r.control.siblings = ['sample-planet-one', 'sample-planet-two'];
    r.settle();
    r.step();
    const pennants = r.driver.anchors(r.space, size).filter((anchor) => anchor.kind === 'landmark');
    expect(pennants.map((anchor) => anchor.id).sort()).toEqual(['gold-1', 'plain-1']);
    // One stands where the camera came down (it faces the camera); the other is on the far side of the world.
    expect(pennants.find((anchor) => anchor.id === 'gold-1')!.visible).toBe(true);
    expect(pennants.find((anchor) => anchor.id === 'plain-1')!.visible).toBe(false);

    r.control.target = target('universe', null);
    r.control.planet = null;
    r.settle();
    r.step();
    expect(r.driver.anchors(r.space, size)).toEqual([]);
  });
});

describe('what the scene shows', () => {
  it('shows only the star at a star and every system at the universe', () => {
    const r = rig(target('star', base.id));
    r.step();
    expect(r.showOnly[r.showOnly.length - 1]).toBe(base.id);
    r.control.target = target('universe', null);
    r.settle();
    r.step();
    expect(r.showOnly[r.showOnly.length - 1]).toBeNull();
  });

  it('compiles the globe once for each scene it is attached to', () => {
    const r = rig(target('universe', null));
    r.step();
    expect(r.compileAsync).toHaveBeenCalledTimes(1);
    r.step();
    r.step();
    expect(r.compileAsync).toHaveBeenCalledTimes(1);
    const other = buildSpace(definition, size.width / size.height, 1);
    r.driver.attach(other);
    r.driver.render(r.renderer, size);
    expect(r.compileAsync).toHaveBeenCalledTimes(2);
  });
});

describe('stations and dust stand apart from the suns', () => {
  /** A station built right beside the first sun, and a forming cloud that lies over it from the whole universe. */
  const crowded: SpaceDefinition = {
    ...definition,
    stations: [{ id: 'station-1', name: 'Station', systemId: base.id, position: { x: 2.3, y: 0.6, z: 0 } }],
    dust: [{ id: 'dust-1', position: { x: -1.5, y: 0.5, z: -2.5 }, radius: 3.4, dots: 300 }],
  };
  const gapOf = (a: { x: number; y: number }, ar: number, b: { x: number; y: number }, br: number): number =>
    Math.hypot(a.x - b.x, a.y - b.y) - ar - br;

  /** The disc of each of the sun, the station and the cloud on screen in the frame just posed, as the screen reads them. */
  const discs = (r: ReturnType<typeof rig>) => {
    const anchors = projectAnchors(r.space, size, undefined);
    const find = (id: string) => anchors.find((anchor) => anchor.id === id)!;
    const sun = find(base.id);
    const station = find('station-1');
    const dust = find('dust-1');
    return {
      sun: { ...sun, radius: sun.radiusPx },
      station: { ...station, radius: stationSize(station.radiusPx) / 2 },
      dust: { ...dust, radius: dust.radiusPx },
    };
  };
  /** Within a tenth of a point of the gap: the solver closes in on it. */
  const CLOSE = 0.1;

  it('keeps the station clear of the sun at a star, where the scene built it over the sun', () => {
    const r = rig(target('star', base.id), crowded);
    r.step();
    const { sun, station } = discs(r);
    expect(gapOf(station, station.radius, sun, sun.radius)).toBeGreaterThanOrEqual(STAND_APART_GAP - CLOSE);
  });

  it('keeps the station and the dust clear of the suns and of each other from the whole universe', () => {
    const r = rig(target('universe', null), crowded);
    const cloud = r.space.anchors.find((anchor) => anchor.kind === 'dust')!.object;
    const built = cloud.position.toArray();
    r.step();
    // The cloud was built over the sun, so it was moved to clear it.
    expect(cloud.position.toArray()).not.toEqual(built);
    const { sun, station, dust } = discs(r);
    expect(gapOf(station, station.radius, sun, sun.radius)).toBeGreaterThanOrEqual(STAND_APART_GAP - CLOSE);
    expect(gapOf(dust, dust.radius, sun, sun.radius)).toBeGreaterThanOrEqual(STAND_APART_GAP - CLOSE);
    expect(gapOf(dust, dust.radius, station, station.radius)).toBeGreaterThanOrEqual(STAND_APART_GAP - CLOSE);
  });

  it('keeps each object’s own place: it comes back to the same frame after a flight, and never drifts', () => {
    const r = rig(target('star', base.id), crowded);
    const objects = r.space.anchors.filter((anchor) => anchor.kind === 'station');
    const place = () => objects[0]!.object.position.toArray();
    const built = objects[0]!.object.position.toArray();
    r.step();
    const atStar = place();
    expect(atStar).not.toEqual(built);
    r.step();
    expect(place()).toEqual(atStar);
    r.control.target = target('universe', null);
    r.settle();
    r.step();
    expect(place()).not.toEqual(atStar);
    r.control.target = target('star', base.id);
    r.settle();
    r.step();
    expect(place()).toEqual(atStar);
  });

  it('pushes smoothly through a flight from the universe to the star: never a jump from one frame to the next', () => {
    const r = rig(target('universe', null), crowded);
    const station = r.space.anchors.find((anchor) => anchor.kind === 'station')!.object;
    const built = station.position.clone();
    const onScreen = (at: THREE.Vector3) => {
      const point = at.clone().project(r.space.camera);
      return { x: (point.x * 0.5 + 0.5) * size.width, y: (-point.y * 0.5 + 0.5) * size.height };
    };
    /** How far, in points, the station is from where it was built, as the camera sees it this frame. */
    const pushed = () => {
      const moved = onScreen(station.position);
      const home = onScreen(built);
      return Math.hypot(moved.x - home.x, moved.y - home.y);
    };
    r.step();
    r.control.target = target('star', base.id);
    const pushes = [pushed()];
    for (let frame = 0; frame < 150; frame += 1) {
      r.step();
      pushes.push(pushed());
      if (!r.last().flying) break;
    }
    const jumps = pushes.slice(1).map((push, index) => Math.abs(push - pushes[index]!));
    expect(pushes.length).toBeGreaterThan(20);
    expect(Math.max(...pushes)).toBeGreaterThan(5);
    expect(Math.max(...jumps)).toBeLessThan(3);
  });

  it('is the same still frame under reduced motion as the frame a flight lands on', () => {
    const flown = rig(target('universe', null), crowded);
    flown.step();
    flown.control.target = target('star', base.id);
    flown.settle();
    flown.step();
    const still = rig(target('universe', null), crowded);
    still.control.reducedMotion = true;
    still.step();
    still.control.target = target('star', base.id);
    still.step();
    const station = (r: ReturnType<typeof rig>) =>
      r.space.anchors.find((anchor) => anchor.kind === 'station')!.object.position.toArray();
    expect(station(still)).toEqual(station(flown));
  });

  it('moves nothing in a scene no driver poses: the shipping map keeps the places it built', () => {
    const plain = buildSpace(crowded, size.width / size.height, 1);
    const object = plain.anchors.find((anchor) => anchor.kind === 'station')!.object;
    const built = object.position.toArray();
    plain.poseAt(1);
    plain.setCamera({ position: [0, 12, 14], target: [0, 0, 0], fov: 38 });
    expect(object.position.toArray()).toEqual(built);
  });
});

describe('what a flight tells the screen', () => {
  /** How many frames a flight to `to` takes from where the rig is. */
  const flightFrames = (r: ReturnType<typeof rig>, to: VoyageTarget) => {
    r.control.target = to;
    r.step();
    return r.settle().length;
  };

  it('flies back to a place it has flown to before in about 0.55 of the time', () => {
    const r = rig(target('universe', null));
    r.step();
    const first = flightFrames(r, target('star', base.id));
    flightFrames(r, target('universe', null));
    const again = flightFrames(r, target('star', base.id));
    expect(again / first).toBeGreaterThan(0.45);
    expect(again / first).toBeLessThan(0.65);
  });

  it('closes in the edges of the sky in a flight, and never at rest or under reduced motion', () => {
    const r = rig(target('universe', null));
    r.step();
    expect(r.last().thrust).toBe(0);
    r.control.target = target('star', base.id);
    r.step();
    r.settle();
    const thrusts = r.frames.map((frame) => frame.thrust ?? 0);
    expect(Math.max(...thrusts)).toBeGreaterThan(0.3);
    for (let i = 0; i < 60; i++) r.step();
    expect(r.last().thrust).toBe(0);
    r.control.reducedMotion = true;
    r.control.target = target('universe', null);
    r.step();
    expect(r.last().thrust).toBe(0);
  });

  it('draws the pale veil only going down to the ground or up from it to its planet: not climbing to a star', () => {
    const r = rig(target('planet', base.id, PLANET));
    r.control.planet = voyagePlanet;
    r.step();
    r.control.target = target('ground', base.id, PLANET);
    r.step();
    r.settle();
    expect(Math.max(...r.frames.map((frame) => frame.entry ?? 0))).toBeGreaterThan(0.4);
    expect(r.last().entry).toBe(0);
    const veiled = (r: ReturnType<typeof rig>, to: VoyageTarget) => {
      const from = r.frames.length;
      r.control.target = to;
      r.step();
      r.settle();
      return Math.max(...r.frames.slice(from).map((frame) => frame.entry ?? 0));
    };
    expect(veiled(r, target('planet', base.id, PLANET))).toBeGreaterThan(0.4);
    veiled(r, target('ground', base.id, PLANET));
    expect(veiled(r, target('star', base.id))).toBe(0);
    const between = rig(target('star', base.id));
    between.step();
    between.control.target = target('star', second.id);
    between.step();
    between.settle();
    expect(Math.max(...between.frames.map((frame) => frame.entry ?? 0))).toBe(0);
  });

  it('says where the sun of the star is at a star stop, and nowhere else', () => {
    const r = rig(target('star', base.id));
    r.step();
    const sun = r.last().sun;
    expect(sun).not.toBeNull();
    expect(sun!.radiusPx).toBeGreaterThan(5);
    expect(sun!.x).toBeGreaterThan(0);
    expect(sun!.x).toBeLessThan(size.width);
    const universe = rig(target('universe', null));
    universe.step();
    expect(universe.last().sun).toBeNull();
  });
});

describe('the web stop (your universe as the whole web)', () => {
  const webRig = (initial: VoyageTarget) => rig(initial, definition, { web: true });
  const webObject = (r: ReturnType<typeof rig>) => r.built.scene.getObjectByName('universe-web');
  const hidden = (r: ReturnType<typeof rig>) => r.showOnly[r.showOnly.length - 1] === NO_SYSTEM;

  it('draws nothing of it at your first stars, where the bodies are as built and the universe is reported as ever', () => {
    const r = webRig(target('universe', null));
    r.step();
    expect(r.last().universe).toMatchObject({ fade: 0, web: 0, bodies: 1 });
    expect(webObject(r)?.visible ?? false).toBe(false);
    expect(hidden(r)).toBe(false);
  });

  it('draws the whole web at the web stop, in the scene, with no star’s body and none of the friends', () => {
    const r = webRig(target('web', null));
    r.step();
    r.step();
    expect(r.last().universe).toMatchObject({ fade: 0, web: 1, bodies: 0 });
    expect(webObject(r)?.visible).toBe(true);
    expect(hidden(r)).toBe(true);
    // The web is a unit ball scaled to its radius and centred on the stars' knot.
    const group = webObject(r)!;
    expect(group.scale.x).toBeGreaterThan(16);
    expect(group.position.x).toBeCloseTo(7, 5);
    expect(Math.abs(group.position.z + 4.5)).toBeLessThan(12);
  });

  it('reports the knot where your stars are, at the middle of the stop, and the web as wide as it fits', () => {
    const r = webRig(target('web', null));
    r.step();
    const universe = r.last().universe!;
    expect(universe.x).toBeCloseTo(size.width / 2, 0);
    expect(universe.y).toBeCloseTo(size.height * 0.455, 0);
    expect(universe.radiusPx).toBeGreaterThan(0.3 * size.width);
    expect(universe.radiusPx).toBeLessThanOrEqual(0.5 * size.width);
  });

  it('measures the friends’ field from the web: not in at the web stop, wholly in at the outer stop, the web a third as big', () => {
    const r = webRig(target('web', null));
    r.step();
    const near = r.last().universe!;
    expect(near.fade).toBe(0);
    r.control.target = target('outer', null);
    r.settle();
    r.step();
    const far = r.last().universe!;
    expect(far.fade).toBe(1);
    expect(far.web).toBe(1);
    expect(far.radiusPx).toBeCloseTo(near.radiusPx / 3.3, 0);
    expect(webObject(r)?.visible).toBe(true);
    expect(hidden(r)).toBe(true);
  });

  it('dives from the web to your stars: the web thins and is gone, the bodies grow back whole, each steadily', () => {
    const r = webRig(target('web', null));
    r.step();
    r.control.target = target('universe', null);
    const webs: number[] = [];
    const bodies: number[] = [];
    for (let i = 0; i < 12 * 30; i += 1) {
      r.step();
      const universe = r.last().universe;
      webs.push(universe?.web ?? 0);
      bodies.push(universe?.bodies ?? 1);
      if (!r.last().flying) break;
    }
    expect(r.last().flying).toBe(false);
    expect(webs[0]!).toBeGreaterThan(0.9);
    expect(webs[webs.length - 1]).toBe(0);
    expect(bodies[0]!).toBeLessThan(0.1);
    expect(bodies[bodies.length - 1]).toBe(1);
    for (let i = 1; i < webs.length; i += 1) {
      expect(webs[i]!).toBeLessThanOrEqual(webs[i - 1]! + 1e-9);
      expect(bodies[i]!).toBeGreaterThanOrEqual(bodies[i - 1]! - 1e-9);
    }
    // Landed at your stars: nothing hidden, the web out of the scene's sight, as before.
    r.step();
    expect(hidden(r)).toBe(false);
    expect(webObject(r)?.visible).toBe(false);
    expect(r.last().universe).toMatchObject({ fade: 0, web: 0, bodies: 1 });
  });

  it('shows the web live as a pinch spreads the camera out from your stars', () => {
    const r = webRig(target('universe', null));
    r.step();
    r.control.zoom = { scale: 2.2, toward: null };
    r.step();
    r.step();
    expect(r.last().universe!.web).toBeGreaterThan(0.5);
    expect(r.last().universe!.bodies).toBeLessThan(0.5);
    expect(webObject(r)?.visible).toBe(true);
  });

  it('is nowhere without a web stop: no web in the scene, the universe stop as it was, a friend’s universe untouched', () => {
    const r = rig(target('universe', null));
    r.step();
    expect(webObject(r)).toBeUndefined();
    expect(r.last().universe).toMatchObject({ fade: 0 });
    expect(r.last().universe).not.toHaveProperty('web');
    r.control.target = target('outer', null);
    r.settle();
    r.step();
    expect(webObject(r)).toBeUndefined();
    expect(r.showOnly.every((id) => id !== NO_SYSTEM)).toBe(true);
    expect(r.last().universe).not.toHaveProperty('web');
  });

  it('puts the web back in the scene when the driver is attached to a new one, and frees it with the driver', () => {
    const r = webRig(target('web', null));
    r.step();
    const first = webObject(r)!;
    r.driver.dispose();
    expect(first.parent).toBeNull();
  });

  it('builds the web when the driver is attached, not on the first frame it shows, and has its programs linked at once', () => {
    const r = webRig(target('universe', null));
    // Before any frame: it is in the scene, empty (no light, no point kept), and the first render asks for its programs.
    const group = webObject(r)!;
    expect(group).toBeDefined();
    expect(group.visible).toBe(true);
    r.step();
    expect(group.visible).toBe(false);
    const compiled = r.compileAsync.mock.calls.map((call) => (call as unknown[])[0]);
    expect(compiled).toContain(group);
    // Without a web stop none is built at all.
    expect(webObject(rig(target('universe', null)))).toBeUndefined();
  });

  it('moves into a scene built again when the driver is attached to it, so the new scene takes its programs first', () => {
    const r = webRig(target('web', null));
    r.step();
    const group = webObject(r)!;
    const next = buildSpace(definition, size.width / size.height, 1);
    expect(group.parent).toBe(r.built.scene);
    r.driver.attach(next);
    expect(group.parent).toBe(next.scene);
    expect(next.scene.getObjectByName('universe-web')).toBe(group);
    expect(r.built.scene.getObjectByName('universe-web')).toBeUndefined();
    // Visible for the new scene's `compile`, and still empty until the next frame poses it.
    expect(group.visible).toBe(true);
  });
});

describe('the supercluster and cluster stops (#871)', () => {
  // "sample-system" is in cluster c1 of supercluster S, and "second-system" in c2 of T.
  const read: GroupsRead = {
    superclusters: [
      { id: 'S', name: 'Sciences' },
      { id: 'T', name: 'Computing' },
    ],
    clusters: [
      { id: 'c1', name: 'Earth', superclusterId: 'S' },
      { id: 'c2', name: 'Machines', superclusterId: 'T' },
    ],
    stars: [
      { systemId: base.id, clusterId: 'c1' },
      { systemId: second.id, clusterId: 'c2' },
    ],
    galaxies: [],
  };
  const groupsAt = (inView: { level: 'supercluster' | 'cluster'; id: string }) => ({
    index: indexGroups(read)!,
    placement: placeGroups(read),
    inView,
  });
  /**
   * As `layOutUniverse` frames a grouped universe (`space-model.ts`): the whole-universe frame, which the web and the outer
   * stop are measured from, also holds each supercluster's nominal disc.
   */
  const frameGroups = (r: ReturnType<typeof rig>) => {
    const discs = [...placeGroups(read).superclusters.values()];
    const focus = r.control.universeFocus;
    const left = Math.min(focus.center.x - focus.halfWidth, ...discs.map((disc) => disc.x - disc.radius));
    const right = Math.max(focus.center.x + focus.halfWidth, ...discs.map((disc) => disc.x + disc.radius));
    const near = Math.min(focus.center.z - focus.halfDepth, ...discs.map((disc) => disc.z - disc.radius));
    const far = Math.max(focus.center.z + focus.halfDepth, ...discs.map((disc) => disc.z + disc.radius));
    r.control.universeFocus = {
      kind: 'universe',
      center: { x: (left + right) / 2, z: (near + far) / 2 },
      halfWidth: (right - left) / 2,
      halfDepth: (far - near) / 2,
    };
  };
  const at = (stop: 'supercluster' | 'cluster', groupId: string): VoyageTarget => ({
    stop,
    groupId,
    systemId: null,
    planetId: null,
    regionId: null,
  });
  const layerOf = (r: ReturnType<typeof rig>, id: string) =>
    r.built.scene.getObjectByName(`universe-group:${id}`) as unknown as THREE.Points<
      THREE.BufferGeometry,
      THREE.ShaderMaterial
    >;

  it('draws a layer for each supercluster once the screen has groups, shows the one you are in whole and the others dim', () => {
    const r = rig(at('supercluster', 'S'), definition, { web: true });
    r.control.placeGroups = groupsAt({ level: 'supercluster', id: 'S' });
    frameGroups(r);
    r.step();
    expect(layerOf(r, 'S').visible).toBe(true);
    expect(layerOf(r, 'S').material.uniforms['uAlpha']!.value).toBe(ALPHA_FULL);
    expect(layerOf(r, 'T').material.uniforms['uAlpha']!.value).toBe(ALPHA_DIM);
    // Standing at a cluster of T, T is the one whole.
    r.control.target = at('cluster', 'c2');
    r.step();
    expect(layerOf(r, 'T').material.uniforms['uAlpha']!.value).toBe(ALPHA_FULL);
    expect(layerOf(r, 'S').material.uniforms['uAlpha']!.value).toBe(ALPHA_DIM);
  });

  it('opens the cluster the camera is at, and closes it as the camera climbs out rather than on the flight’s first frame', () => {
    const r = rig(at('cluster', 'c1'), definition, { web: true });
    r.control.placeGroups = groupsAt({ level: 'cluster', id: 'c1' });
    frameGroups(r);
    r.settle();
    const uniforms = () => layerOf(r, 'S').material.uniforms;
    // c1 is the first cluster of S, at its middle: slot 0, whole at its stop.
    expect(uniforms()['uOpenSlot']!.value).toBe(0);
    expect(uniforms()['uOpen']!.value).toBeCloseTo(1, 3);
    // Back to the supercluster: the target is S at once, but the camera is still at the cluster.
    r.control.target = at('supercluster', 'S');
    r.step();
    expect(uniforms()['uOpenSlot']!.value).toBe(0);
    expect(uniforms()['uOpen']!.value).toBeGreaterThan(0.9);
    r.settle();
    expect(uniforms()['uOpen']!.value).toBe(0);
  });

  it('draws none without groups, and frees what it drew with the driver', () => {
    const r = rig(target('universe', null), definition, { web: true });
    r.step();
    expect(layerOf(r, 'S')).toBeUndefined();
    r.control.placeGroups = groupsAt({ level: 'supercluster', id: 'S' });
    frameGroups(r);
    r.control.target = at('supercluster', 'S');
    r.step();
    expect(layerOf(r, 'S')).toBeDefined();
    r.driver.dispose();
    expect(layerOf(r, 'S')).toBeUndefined();
  });

  it('tells the screen where the centres are: the superclusters at the web, the clusters of the one in view at a supercluster, none at a star', () => {
    const r = rig(target('web', null), definition, { web: true });
    r.control.placeGroups = groupsAt({ level: 'supercluster', id: 'S' });
    frameGroups(r);
    r.step();
    expect(r.last().groups?.superclusters.map((group) => group.id)).toEqual(['S', 'T']);
    expect(r.last().groups?.clusters).toEqual([]);
    r.control.target = at('supercluster', 'S');
    r.settle();
    expect(r.last().groups?.clusters.map((group) => group.id)).toEqual(['c1']);
    for (const group of [...r.last().groups!.superclusters, ...r.last().groups!.clusters])
      expect([group.x, group.y, group.radiusPx].every(Number.isFinite)).toBe(true);
    r.control.target = target('star', base.id);
    r.settle();
    r.step();
    expect(r.last().groups ?? null).toBeNull();
  });

  it('cuts to the home supercluster when the groups arrive before the person has gone anywhere, and flies from there on', () => {
    const r = rig(target('universe', null), definition, { web: true });
    r.step();
    r.control.placeGroups = groupsAt({ level: 'supercluster', id: 'S' });
    frameGroups(r);
    r.control.target = at('supercluster', 'S');
    r.step();
    expect(r.last().flying).toBe(false);
    // Having been somewhere is having gone: the next change of place is a flight.
    r.control.target = at('cluster', 'c1');
    r.step();
    expect(r.last().flying).toBe(true);
  });
});

describe('a galaxy of your own universe (#928)', () => {
  // "second-system" is a galaxy: its planets are its topics, drawn as stars on its arms by the galaxy layer.
  const worlds = galaxyWorldsOf(['second-system'], definition.systems, new Map());
  const galaxyTarget = (extra: Partial<VoyageTarget> = {}): VoyageTarget => ({
    stop: 'galaxy',
    systemId: 'second-system',
    planetId: null,
    regionId: null,
    ...extra,
  });
  const hidden = (object: THREE.Object3D): boolean => {
    for (let node: THREE.Object3D | null = object; node !== null; node = node.parent) if (!node.visible) return true;
    return false;
  };

  it('does not draw the scene’s own system of a galaxy, and draws every other system as it did', () => {
    const r = rig(galaxyTarget(), definition, { galaxyWorlds: worlds });
    r.step();
    expect(hidden(r.built.script.planet('second-sample-planet-one')!.object)).toBe(true);
    r.control.target = target('universe', null);
    r.settle();
    r.step();
    expect(hidden(r.built.script.planet('second-sample-planet-one')!.object)).toBe(true);
    expect(hidden(r.built.script.planet(PLANET)!.object)).toBe(false);
  });

  it('stands at the galaxy’s own distances, nearer for its black hole and nearer still for a star', () => {
    const r = rig(galaxyTarget(), definition, { galaxyWorlds: worlds });
    const galaxy = r.step();
    const resting = (to: VoyageTarget) => {
      r.control.target = to;
      return r.settle().at(-1)!;
    };
    expect(resting(galaxyTarget({ heart: true }))).toBeLessThan(galaxy);
    const star = resting({
      stop: 'star',
      systemId: 'second-system',
      planetId: 'second-sample-planet-one',
      regionId: null,
    });
    expect(star).toBeLessThan(galaxy);
    expect(r.last().heart).toBeNull();
  });

  it('reports no black hole away from the galaxy', () => {
    const r = rig(galaxyTarget(), definition, { galaxyWorlds: worlds });
    r.step();
    r.control.target = target('universe', null);
    r.settle();
    r.step();
    expect(r.last().heart).toBeNull();
  });

  it('is a scene with none when the person has no galaxy', () => {
    const r = rig(target('star', 'second-system'), definition);
    r.step();
    expect(hidden(r.built.script.planet('second-sample-planet-one')!.object)).toBe(false);
    expect(r.driver.anchors(r.space, size)).toEqual([]);
  });

  it('draws the other stars of the cluster at the galaxy, stepped back, where it draws a star’s own system alone', () => {
    const r = rig(galaxyTarget(), definition, { galaxyWorlds: worlds });
    const { dims } = r;
    r.step();
    expect(hidden(r.built.script.planet(PLANET)!.object)).toBe(false);
    expect(dims.at(-1)).toBeCloseTo(0.35, 6);
    // At a star of the galaxy too; out at the cluster they are whole.
    r.control.target = {
      stop: 'star',
      systemId: 'second-system',
      planetId: 'second-sample-planet-one',
      regionId: null,
    };
    r.settle();
    r.step();
    expect(hidden(r.built.script.planet(PLANET)!.object)).toBe(false);
    expect(dims.at(-1)).toBeCloseTo(0.35, 6);
    r.control.target = target('universe', null);
    r.settle();
    r.step();
    expect(dims.at(-1)).toBe(1);
  });

  it('keeps hiding the other stars at a star that is no part of a galaxy, and never steps any back', () => {
    const r = rig(target('star', 'second-system'), definition);
    r.step();
    expect(hidden(r.built.script.planet(PLANET)!.object)).toBe(true);
    expect(r.dims.every((share) => share === 1)).toBe(true);
  });
});

describe('the moment a star becomes a galaxy, in your own universe (#984)', () => {
  const worlds = galaxyWorldsOf(['second-system'], definition.systems, new Map());
  const galaxyTarget = (extra: Partial<VoyageTarget> = {}): VoyageTarget => ({
    stop: 'galaxy',
    systemId: 'second-system',
    planetId: null,
    regionId: null,
    ...extra,
  });
  const former = worlds.worlds[0]!.former;
  const shape = worlds.worlds[0]!.subject.shape;
  const plan = planMoment({
    reducedMotion: false,
    radius: SCALE_A.radius,
    planets: former.planets.map((planet) => ({
      radius: planet.orbitRadius,
      startAngle: planet.startAngle,
      speed: orbitSpeedOf(former, planet.orbitRadius),
    })),
    slots: former.planets.map((_, ordinal) => starSlot(ordinal, shape)),
  });
  /** What the stage hands the driver: the moment's own clock, over the real pure moment. */
  function runOf(systemId = 'second-system') {
    const state = createMomentState(former.planets.length);
    const at = jest.fn((seconds: number): MomentState | undefined =>
      seconds > plan.seconds + MOMENT_TAIL ? undefined : momentAt(plan, seconds, seconds, state),
    );
    const cut = jest.fn(() => false);
    const run: GalaxyMomentRun = { systemId, at, cut, live: () => true };
    return { run, at, cut };
  }
  /** The state the moment's clock was last asked for (the same object, filled in place). */
  const lastState = (at: jest.Mock<MomentState | undefined, [number]>): MomentState | undefined =>
    at.mock.results.at(-1)?.value as MomentState | undefined;
  /** Objects the scene holds: the star it was is built into it only while the moment plays. */
  const objectsIn = (r: ReturnType<typeof rig>): number => {
    let count = 0;
    r.built.scene.traverse(() => (count += 1));
    return count;
  };

  it('plays where the camera rests at the galaxy’s stop: the camera runs from the star’s stop out to the galaxy’s', () => {
    const r = rig(galaxyTarget(), definition, { galaxyWorlds: worlds });
    const resting = r.step();
    const { run, at } = runOf();
    r.control.galaxyMoment = run;
    const first = r.step();
    expect(first).toBeCloseTo(formerStarDistance(size), 3);
    expect(first).toBeLessThan(resting);
    // The moment's own clock starts at 0 on the first frame it is drawn.
    expect(at.mock.calls[0]![0]).toBe(0);
    const distances = [first];
    for (let i = 0; i < 40 * 30 && lastState(at)?.done !== true; i += 1) distances.push(r.step());
    expect(lastState(at)?.done).toBe(true);
    expect(distances.at(-1)).toBeCloseTo(resting, 3);
    expect(distances.every((distance, index) => index === 0 || distance >= distances[index - 1]! - 1e-6)).toBe(true);
    // Once it is over the camera is where the person is, and the moment's clock is no longer asked for.
    r.step();
    expect(r.step()).toBeCloseTo(resting, 3);
  });

  it('steps the cluster’s other stars back as the camera goes out, from whole to the galaxy’s share', () => {
    const r = rig(galaxyTarget(), definition, { galaxyWorlds: worlds });
    r.step();
    const { run, at } = runOf();
    r.control.galaxyMoment = run;
    r.step();
    expect(r.dims.at(-1)).toBeCloseTo(1, 3);
    for (let i = 0; i < 40 * 30 && lastState(at)?.done !== true; i += 1) r.step();
    r.step();
    expect(r.dims.at(-1)).toBeCloseTo(0.35, 6);
  });

  it('builds the star the galaxy was only while it plays, and frees it when it is over', () => {
    const r = rig(galaxyTarget(), definition, { galaxyWorlds: worlds });
    r.step();
    const atRest = objectsIn(r);
    const compiled = r.compileAsync.mock.calls.length;
    const { run, at } = runOf();
    r.control.galaxyMoment = run;
    r.step();
    r.step();
    expect(objectsIn(r)).toBeGreaterThan(atRest);
    // Its programs are taken before the frame that draws it, not in the middle of the moment.
    expect(r.compileAsync.mock.calls.length).toBeGreaterThan(compiled);
    for (let i = 0; i < 40 * 30 && lastState(at)?.done !== true; i += 1) r.step();
    r.step();
    expect(objectsIn(r)).toBe(atRest);
  });

  it('plays nothing away from the galaxy’s stop, at its heart, in a flight, or for a galaxy that is not the one named', () => {
    for (const where of [
      target('universe', null),
      galaxyTarget({ heart: true }),
      { stop: 'star' as const, systemId: 'second-system', planetId: 'second-sample-planet-one', regionId: null },
    ]) {
      const r = rig(where, definition, { galaxyWorlds: worlds });
      const { run, at } = runOf();
      r.step();
      r.control.galaxyMoment = run;
      r.settle();
      r.step();
      expect(at).not.toHaveBeenCalled();
    }
    const other = rig(galaxyTarget(), definition, { galaxyWorlds: worlds });
    const elsewhere = runOf('another-system');
    other.step();
    other.control.galaxyMoment = elsewhere.run;
    other.step();
    other.step();
    expect(elsewhere.at).not.toHaveBeenCalled();
    // Flying to the galaxy's stop: nothing plays until the camera has landed.
    const flying = rig(target('universe', null), definition, { galaxyWorlds: worlds });
    const run = runOf();
    flying.step();
    flying.control.galaxyMoment = run.run;
    flying.control.target = galaxyTarget();
    flying.step();
    expect(flying.last().flying).toBe(true);
    expect(run.at).not.toHaveBeenCalled();
    flying.settle();
    flying.step();
    expect(run.at).toHaveBeenCalled();
  });

  it('plays nothing under reduced motion', () => {
    const r = rig(galaxyTarget(), definition, { galaxyWorlds: worlds });
    r.control.reducedMotion = true;
    const { run, at } = runOf();
    r.control.galaxyMoment = run;
    r.step();
    r.step();
    expect(at).not.toHaveBeenCalled();
  });

  it('asks the moment whether each frame is a cut, and shows no thrust for one', () => {
    const r = rig(galaxyTarget(), definition, { galaxyWorlds: worlds });
    r.step();
    const { run, cut } = runOf();
    r.control.galaxyMoment = run;
    r.step();
    cut.mockReturnValue(true);
    r.step();
    expect(cut).toHaveBeenCalled();
    expect(r.last().thrust).toBe(0);
  });
});

describe('the fall into a black hole, in your own universe (#983)', () => {
  const worlds = galaxyWorldsOf(['second-system'], definition.systems, new Map());
  const stop = (extra: Partial<VoyageTarget> = {}): VoyageTarget => ({
    stop: 'galaxy',
    systemId: 'second-system',
    planetId: null,
    regionId: null,
    ...extra,
  });
  const heartTarget = (): VoyageTarget => stop({ heart: true });
  /** What the stage hands the driver: a fall that holds the camera at `share` of the hole stop's distance, and what it was asked. */
  function fallOf(share: () => number, rest: number, systemId = 'second-system') {
    const at = jest.fn((_t: number): FallHold => ({
      distance: rest * share(),
      turn: 2.5,
      flying: false,
      covered: false,
      snapshot: false,
    }));
    const drawn = jest.fn();
    const snapshot = jest.fn();
    const run: GalaxyFallRun = { systemId, at, drawn, snapshot, key: () => false, live: () => true };
    return { run, at, drawn, snapshot };
  }
  /** How far the camera stands from a target's place at rest, as the driver poses it. */
  function restAt(where: VoyageTarget): number {
    const r = rig(where, definition, { galaxyWorlds: worlds });
    let distance = 0;
    for (let i = 0; i < 6; i += 1) distance = r.step();
    return distance;
  }
  /** A rig at the heart, settled, with the distance it rests at. */
  function atHeart() {
    const r = rig(heartTarget(), definition, { galaxyWorlds: worlds });
    let rest = 0;
    for (let i = 0; i < 6; i += 1) rest = r.step();
    return { r, rest };
  }

  it('holds the camera where it says while the camera rests at the heart of its galaxy, and tells it where the hole stood', () => {
    const { r, rest } = atHeart();
    const fall = fallOf(() => 0.4, rest);
    r.control.galaxyFall = fall.run;
    r.step();
    expect(r.step()).toBeCloseTo(rest * 0.4, 3);
    expect(fall.at).toHaveBeenCalled();
    expect(fall.drawn).toHaveBeenCalled();
    const [drawnAt] = fall.drawn.mock.calls.at(-1) as [number, unknown];
    expect(typeof drawnAt).toBe('number');
  });

  it('is asked for nothing away from the heart, for another galaxy, under reduced motion or in a flight', () => {
    for (const where of [stop(), target('universe', null)]) {
      const r = rig(where, definition, { galaxyWorlds: worlds });
      r.step();
      const fall = fallOf(() => 0.4, 1);
      r.control.galaxyFall = fall.run;
      r.settle();
      r.step();
      expect(fall.at).not.toHaveBeenCalled();
    }
    const other = atHeart();
    const elsewhere = fallOf(() => 0.4, other.rest, 'another-system');
    other.r.control.galaxyFall = elsewhere.run;
    other.r.step();
    expect(elsewhere.at).not.toHaveBeenCalled();
    const reduced = rig(heartTarget(), definition, { galaxyWorlds: worlds });
    reduced.control.reducedMotion = true;
    const still = fallOf(() => 0.4, 1);
    reduced.control.galaxyFall = still.run;
    reduced.step();
    reduced.step();
    expect(still.at).not.toHaveBeenCalled();
    // A flight to the heart: nothing is held until the camera has landed.
    const flying = rig(stop(), definition, { galaxyWorlds: worlds });
    const run = fallOf(() => 0.4, 1);
    flying.step();
    flying.control.galaxyFall = run.run;
    flying.control.target = heartTarget();
    flying.step();
    expect(flying.last().flying).toBe(true);
    expect(run.at).not.toHaveBeenCalled();
    flying.settle();
    flying.step();
    expect(run.at).toHaveBeenCalled();
  });

  it('lets go with the target as it was (Back before the plunge): the camera flies back to the stop from where the fall left it, with no flight line', () => {
    const { r, rest } = atHeart();
    const fall = fallOf(() => 0.3, rest);
    r.control.galaxyFall = fall.run;
    r.step();
    const held = r.step();
    expect(held).toBeCloseTo(rest * 0.3, 3);
    r.control.galaxyFall = null;
    const back = r.step();
    expect(back).toBeGreaterThanOrEqual(held * 0.99);
    expect(back).toBeLessThan(rest * 0.9);
    expect(r.last().falling).toBe(true);
    const flown = r.settle();
    expect(flown.at(-1)).toBeCloseTo(rest, 2);
    expect(flown.every((distance, index) => index === 0 || distance >= flown[index - 1]! - 1e-6)).toBe(true);
    // Landed: the camera rests at the stop, no flight is under way and none is told.
    expect(r.last().flying).toBe(false);
  });

  it('takes the way out from where the fall left the camera: a flight to the galaxy’s stop that starts at the held distance', () => {
    const { r, rest } = atHeart();
    const fall = fallOf(() => 0.15, rest);
    r.control.galaxyFall = fall.run;
    r.step();
    const held = r.step();
    // The way out: the person leaves the heart, and the fall is let go in the same moment.
    r.control.target = stop();
    r.control.galaxyFall = null;
    const first = r.step();
    expect(first).toBeLessThan(rest * 0.6);
    expect(Math.abs(Math.log(first / held))).toBeLessThan(0.5);
    expect(r.last().flying).toBe(true);
    expect(r.last().falling).toBe(false);
    const flown = r.settle(20);
    expect(flown.at(-1)).toBeCloseTo(restAt(stop()), 1);
    expect(flown.at(-1)).toBeGreaterThan(rest * 10);
  });

  /** A renderer that takes any call, and counts the draws: the sky pass uses more of it than a unit test of the camera needs. */
  function drawingRenderer(draws: { count: number }): THREE.WebGLRenderer {
    return new Proxy(
      {},
      {
        get: (_target, name) => {
          if (name === 'render') return () => void (draws.count += 1);
          // A browser's context: the sky pass reads it once, to know how smooth its picture of the sky can be.
          if (name === 'getContext') return () => ({});
          if (name === 'getDrawingBufferSize') return (into: THREE.Vector2) => into.set(size.width, size.height);
          if (name === 'getSize') return (into: THREE.Vector2) => into.set(size.width, size.height);
          if (name === 'getPixelRatio') return () => 1;
          if (name === 'info') return { programs: [] };
          return () => null;
        },
      },
    ) as unknown as THREE.WebGLRenderer;
  }

  it('draws nothing of the galaxy while the fall covers it, and draws it again once it does not', () => {
    const { r, rest } = atHeart();
    const draws = { count: 0 };
    const renderer = drawingRenderer(draws);
    let covered = false;
    const fall = fallOf(() => 0.5, rest);
    fall.at.mockImplementation(() => ({ distance: rest * 0.5, turn: 0, flying: false, covered, snapshot: false }));
    r.control.galaxyFall = fall.run;
    const drawsOf = (cover: boolean): number => {
      covered = cover;
      r.step();
      const before = draws.count;
      r.driver.drawScene?.(renderer, r.space, size);
      return draws.count - before;
    };
    expect(drawsOf(false)).toBeGreaterThan(0);
    expect(drawsOf(true)).toBe(0);
    expect(drawsOf(false)).toBeGreaterThan(0);
  });

  it('keeps what the fall turned the galaxy by after it: the stars stand where the turn put them once the camera is out at the galaxy', () => {
    const draws = { count: 0 };
    const renderer = drawingRenderer(draws);
    const starsAfterFallTurning = (turn: number): number[] => {
      const { r, rest } = atHeart();
      const fall = fallOf(() => 0.5, rest);
      fall.at.mockImplementation(() => ({
        distance: rest * 0.5,
        turn,
        flying: false,
        covered: false,
        snapshot: false,
      }));
      r.control.galaxyFall = fall.run;
      for (let i = 0; i < 3; i += 1) {
        r.step();
        r.driver.drawScene?.(renderer, r.space, size);
      }
      // The way out: the person leaves the heart and the fall is let go.
      r.control.target = stop();
      r.control.galaxyFall = null;
      r.settle(20);
      r.step();
      r.driver.drawScene?.(renderer, r.space, size);
      return r.driver
        .anchors(r.space, size)
        .filter((anchor) => anchor.kind === 'system')
        .flatMap((anchor) => [Math.round(anchor.x), Math.round(anchor.y)]);
    };
    const still = starsAfterFallTurning(0);
    expect(still.length).toBeGreaterThan(0);
    expect(starsAfterFallTurning(0)).toEqual(still);
    expect(starsAfterFallTurning(1.3)).not.toEqual(still);
  });

  it('copies the frame for the smear only when the fall asks for it, and nothing otherwise', () => {
    class Canvas {}
    const globals = globalThis as { HTMLCanvasElement?: unknown };
    const original = globals.HTMLCanvasElement;
    globals.HTMLCanvasElement = Canvas;
    try {
      const { r, rest } = atHeart();
      const domElement = new Canvas();
      (r.renderer as unknown as { domElement: unknown }).domElement = domElement;
      let wanted = false;
      const fall = fallOf(() => 0.5, rest);
      fall.at.mockImplementation((_t) => ({
        distance: rest * 0.5,
        turn: 0,
        flying: true,
        covered: false,
        snapshot: wanted,
      }));
      r.control.galaxyFall = fall.run;
      r.step();
      r.step();
      expect(fall.snapshot).not.toHaveBeenCalled();
      wanted = true;
      r.step();
      expect(fall.snapshot).toHaveBeenCalledWith(domElement);
    } finally {
      globals.HTMLCanvasElement = original;
    }
  });
});
