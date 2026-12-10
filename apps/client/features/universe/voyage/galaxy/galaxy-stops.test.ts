import * as THREE from 'three';
import { STAR_REACH } from '../groups/group-layout';
import { galaxyShape, STAR_RING, starSlot } from './galaxy-shape';
import {
  galaxyChain,
  galaxyDistances,
  leanFor,
  peakOf,
  placeOnGalaxy,
  SCALE_A,
  SCALE_B,
  stepIn,
  stepOut,
  SYSTEM_REACH,
  type GalaxyPlaces,
  type GalaxyTarget,
} from './galaxy-stops';

const PHONE = { width: 390, height: 844 };
const DESKTOP = { width: 1440, height: 900 };
const at = (stop: GalaxyTarget['stop'], star: number | null = null): GalaxyTarget => ({ stop, star });

describe('a galaxy drawn inside its star’s own reach (scale a)', () => {
  it('keeps every star of the galaxy, with its planets, inside the reach the star had, so nothing outside moves', () => {
    expect(STAR_RING.outer * SCALE_A.radius + SYSTEM_REACH * SCALE_A.starScale).toBeLessThanOrEqual(STAR_REACH);
  });

  it('makes the galaxy stop one more step of about ten, like the ladder’s others', () => {
    for (const size of [PHONE, DESKTOP]) {
      const distances = galaxyDistances(SCALE_A, size);
      expect(distances.galaxy / distances.star).toBeGreaterThan(8);
      expect(distances.galaxy / distances.star).toBeLessThan(16);
      expect(distances.cluster).toBeGreaterThan(distances.galaxy);
      expect(distances.heart).toBeLessThan(distances.galaxy);
    }
  });

  it('scale b is the prototype’s ratio, 432 times', () => {
    const distances = galaxyDistances(SCALE_B, PHONE);
    expect(distances.galaxy / distances.star).toBeCloseTo(432.1, 0);
  });
});

describe('placing a point of the disc', () => {
  const pose = {
    centre: [11, 0, -4] as const,
    radius: 5.5,
    lean: leanFor(galaxyShape('Machine learning').tilt),
    turn: 0.7,
  };

  it('is where three.js puts a child of a group leant about x and a disc turned about y in it', () => {
    const galaxy = new THREE.Group();
    galaxy.position.set(...pose.centre);
    galaxy.rotation.x = pose.lean;
    const disc = new THREE.Group();
    disc.rotation.y = pose.turn;
    galaxy.add(disc);
    const slot = starSlot(2, galaxyShape('Machine learning'));
    const child = new THREE.Object3D();
    child.position.set(slot.x * pose.radius, slot.y * pose.radius, slot.z * pose.radius);
    disc.add(child);
    galaxy.updateMatrixWorld(true);
    const world = child.getWorldPosition(new THREE.Vector3());
    const placed = placeOnGalaxy(slot, pose);
    expect(placed[0]).toBeCloseTo(world.x, 9);
    expect(placed[1]).toBeCloseTo(world.y, 9);
    expect(placed[2]).toBeCloseTo(world.z, 9);
  });

  it('keeps a point its distance from the middle however the galaxy turns', () => {
    const slot = starSlot(5, galaxyShape('Machine learning'));
    const rho = Math.hypot(slot.x, slot.y, slot.z) * pose.radius;
    for (const turn of [0, 1, 2.5]) {
      const placed = placeOnGalaxy(slot, { ...pose, turn });
      expect(Math.hypot(placed[0] - 11, placed[1], placed[2] + 4)).toBeCloseTo(rho, 9);
    }
  });
});

describe('the galaxy’s stops', () => {
  const distances = galaxyDistances(SCALE_A, PHONE);
  const places: GalaxyPlaces = {
    cluster: [0, 0, 0],
    galaxy: [11, 0, 0],
    stars: [
      [12, 0, 1],
      [9, 0, -2],
    ],
  };

  it('chains a place to the galaxy and then the cluster, each link farther out', () => {
    for (const target of [at('star', 1), at('heart'), at('galaxy'), at('cluster')]) {
      const chain = galaxyChain(target, places, distances);
      chain.slice(1).forEach((link, index) => expect(link.distance).toBeGreaterThan(chain[index]!.distance));
      expect(chain[chain.length - 1]!.point).toEqual([0, 0, 0]);
    }
    expect(galaxyChain(at('star', 1), places, distances)[0]!.point).toEqual([9, 0, -2]);
  });

  it('climbs to the galaxy between two of its stars, or a star and its heart, and never otherwise', () => {
    expect(peakOf(at('star', 0), at('star', 1), distances)).toBe(distances.galaxy);
    expect(peakOf(at('star', 0), at('heart'), distances)).toBe(distances.galaxy);
    expect(peakOf(at('galaxy'), at('star', 1), distances)).toBeNull();
    expect(peakOf(at('cluster'), at('heart'), distances)).toBeNull();
    expect(peakOf(at('star', 1), at('star', 1), distances)).toBeNull();
  });

  it('steps out a stop at a time, to the cluster, and in to the star it is pointed at', () => {
    expect(stepOut(at('star', 2))).toEqual(at('galaxy'));
    expect(stepOut(at('heart'))).toEqual(at('galaxy'));
    expect(stepOut(at('galaxy'))).toEqual(at('cluster'));
    expect(stepOut(at('cluster'))).toBeNull();
    expect(stepIn(at('cluster'))).toEqual(at('galaxy'));
    expect(stepIn(at('galaxy'), 3)).toEqual(at('star', 3));
    expect(stepIn(at('star', 3))).toBeNull();
  });
});
