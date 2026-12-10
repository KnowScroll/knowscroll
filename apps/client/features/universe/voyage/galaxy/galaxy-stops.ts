/**
 * The stops of a galaxy and the camera's chains through them (#928, session 1: the developer gallery only). Pure and
 * three-free. A galaxy is a star that outgrew itself, drawn by the device inside the space the star already had, so
 * nothing outside it moves (the proposal's scale A): the galaxy is `STAR_REACH` across in radius, its stars (the old
 * star's topics) are whole solar systems drawn `starScale` of their size, on its arms, and its sun became the black hole
 * at its middle.
 *
 * The stops, outermost first: the cluster the star always stood in, the galaxy, and inside it one of its stars or the
 * black hole ("the heart"), which is a stop of the galaxy and not a level of its own (the prototype's `{lvl: 'galaxy',
 * hole: true}`). A flight between two places in one galaxy climbs to the galaxy stop and falls back (`peakOf`), as every
 * flight between two places neither of which holds the other does.
 */
import type { Vec3 } from '../../space/camera-rig';
import { focalOf, clusterStopDistance, type ViewSize } from '../voyage-chains';
import type { Chain } from '../flight';
import { STAR_REACH } from '../groups/group-layout';
import type { DiscPoint } from './galaxy-shape';

/** Where the camera is in or round a galaxy. `star` names one of its stars. */
export type GalaxyStop = 'cluster' | 'galaxy' | 'heart' | 'star';

export interface GalaxyTarget {
  readonly stop: GalaxyStop;
  /** The star's ordinal in the galaxy at the `star` stop; null everywhere else. */
  readonly star: number | null;
}

/**
 * How a galaxy is drawn against what is round it. `a` (proposed): the galaxy keeps the star's own reach and its stars
 * are a tenth of an ordinary star's size, so the galaxy stop is one more step of about ten, like the ladder's others.
 * `b` (the prototype's ratio, for comparison only): the same galaxy with stars small enough that the galaxy stop is 432
 * times a star's.
 */
export interface GalaxyScale {
  readonly name: 'a' | 'b';
  /** The galaxy's radius, scene units. */
  readonly radius: number;
  /** A star of the galaxy is an ordinary solar system drawn at this share of its size. */
  readonly starScale: number;
}

/** A solar system's reach, scene units: its outer orbit and what stands beside it (a planet's orbit is 1.5 to 3.5). */
export const SYSTEM_REACH = 3.2;
/** At its stop a galaxy's radius spans this share of the short side (the prototype's 170 points on a 390-point phone). */
const GALAXY_SHARE = 170 / 390;
/** At its stop a star's reach spans this share of the short side. */
const STAR_SHARE = 0.3;
/** The prototype's black-hole stop, as a share of its galaxy stop (`DHOLE / DGAL`, 7.1 / 432.1). */
const HEART_OF_GALAXY = 7.1 / 432.1;
/** The prototype's galaxy stop, as a multiple of its star stop (`DGAL / DSYS`). */
const MOCK_GALAXY_OVER_STAR = 432.1;
/** The cluster stop is never nearer than this many times the galaxy stop. */
const CLUSTER_OVER_GALAXY = 3;
/** The black hole's radius as a share of its galaxy's (`RG * 0.006`). */
export const HOLE_SHARE = 0.006;
/** The black hole is never drawn smaller than this, layout points (the prototype's floor). */
export const HOLE_FLOOR_PX = 6.5;

/** The short side the prototype frames with: the width, or 0.62 of the height where that is less. */
const shortSide = (size: ViewSize): number => Math.min(size.width, 0.62 * size.height);

/** How far from a thing of `radius` the camera stands so that it spans `share` of the short side. */
const fitDistance = (radius: number, share: number, size: ViewSize): number =>
  (focalOf(size) * radius) / (share * shortSide(size));

export const SCALE_A: GalaxyScale = { name: 'a', radius: STAR_REACH, starScale: 0.1 };

/** Scale `b`: stars so small that the galaxy stop is the prototype's 432 times a star's (it does not depend on the size). */
export const SCALE_B: GalaxyScale = {
  name: 'b',
  radius: STAR_REACH,
  starScale: (STAR_REACH * STAR_SHARE) / (GALAXY_SHARE * SYSTEM_REACH * MOCK_GALAXY_OVER_STAR),
};

/** The camera's distance at each stop, for a view of `size`. */
export interface GalaxyDistances {
  readonly cluster: number;
  readonly galaxy: number;
  readonly heart: number;
  readonly star: number;
}

export function galaxyDistances(scale: GalaxyScale, size: ViewSize): GalaxyDistances {
  const galaxy = fitDistance(scale.radius, GALAXY_SHARE, size);
  return {
    cluster: Math.max(clusterStopDistance(size), galaxy * CLUSTER_OVER_GALAXY),
    galaxy,
    heart: galaxy * HEART_OF_GALAXY,
    star: fitDistance(SYSTEM_REACH * scale.starScale, STAR_SHARE, size),
  };
}

/** A galaxy as it stands this frame: where it is, how big, and how it is tipped and turned. */
export interface GalaxyPose {
  readonly centre: Vec3;
  readonly radius: number;
  /** How far the disc is tipped toward the camera from lying flat in the map's plane, radians. */
  readonly lean: number;
  /** How far it has turned about its own axis, radians. */
  readonly turn: number;
}

/**
 * The camera looks down at the map's plane from 30 degrees (`voyage-view.ts`), so a disc lying flat in it is seen 60
 * degrees from face on. A galaxy tipped `tilt` from face on leans toward the camera by the difference.
 */
export const leanFor = (tilt: number): number => Math.PI / 3 - tilt;

/** A point of the unit disc where the galaxy puts it: turned about the disc's axis, leant, scaled and moved. */
export function placeOnGalaxy(point: DiscPoint, pose: GalaxyPose): Vec3 {
  const cosTurn = Math.cos(pose.turn);
  const sinTurn = Math.sin(pose.turn);
  // Turn about y (three.js's sense: x toward -z), then lean about x: the order of an Euler 'XYZ' group.
  const x = point.x * cosTurn + point.z * sinTurn;
  const z = -point.x * sinTurn + point.z * cosTurn;
  const cosLean = Math.cos(pose.lean);
  const sinLean = Math.sin(pose.lean);
  const y = point.y * cosLean - z * sinLean;
  const zz = point.y * sinLean + z * cosLean;
  return [pose.centre[0] + x * pose.radius, pose.centre[1] + y * pose.radius, pose.centre[2] + zz * pose.radius];
}

/** Where everything a chain passes through is this frame. */
export interface GalaxyPlaces {
  readonly cluster: Vec3;
  readonly galaxy: Vec3;
  /** Each star of the galaxy, by ordinal. */
  readonly stars: readonly Vec3[];
}

/** The chain of a target: its own link first, then the galaxy's, then the cluster's. */
export function galaxyChain(target: GalaxyTarget, places: GalaxyPlaces, distances: GalaxyDistances): Chain {
  const cluster = { distance: distances.cluster, point: places.cluster };
  const galaxy = { distance: distances.galaxy, point: places.galaxy };
  switch (target.stop) {
    case 'cluster':
      return [cluster];
    case 'galaxy':
      return [galaxy, cluster];
    case 'heart':
      return [{ distance: distances.heart, point: places.galaxy }, galaxy, cluster];
    case 'star':
      return [{ distance: distances.star, point: places.stars[target.star ?? 0] ?? places.galaxy }, galaxy, cluster];
  }
}

/** The distance a target's stop stands at. */
export function distanceOf(target: GalaxyTarget, distances: GalaxyDistances): number {
  return distances[target.stop];
}

/**
 * The stop that holds both ends of a flight when neither holds the other: two stars of the galaxy, or a star and the
 * black hole, have the galaxy over them. Null when one end holds the other (the cluster holds everything; the galaxy
 * holds its stars and its heart).
 */
export function peakOf(from: GalaxyTarget, to: GalaxyTarget, distances: GalaxyDistances): number | null {
  const inside = (target: GalaxyTarget): boolean => target.stop === 'star' || target.stop === 'heart';
  if (!inside(from) || !inside(to)) return null;
  return from.stop === to.stop && from.star === to.star ? null : distances.galaxy;
}

export const sameTarget = (a: GalaxyTarget, b: GalaxyTarget): boolean => a.stop === b.stop && a.star === b.star;

/** One stop out: a star or the heart to the galaxy, the galaxy to its cluster. Null at the cluster: nothing is above here. */
export function stepOut(target: GalaxyTarget): GalaxyTarget | null {
  if (target.stop === 'cluster') return null;
  return { stop: target.stop === 'galaxy' ? 'cluster' : 'galaxy', star: null };
}

/**
 * One stop in: the cluster to the galaxy, the galaxy to the star nearest `toward` (its ordinal; the first by default).
 * Null at a star or the heart: what is below a star is a planet, which this gallery does not draw.
 */
export function stepIn(target: GalaxyTarget, toward = 0): GalaxyTarget | null {
  if (target.stop === 'cluster') return { stop: 'galaxy', star: null };
  if (target.stop === 'galaxy') return { stop: 'star', star: toward };
  return null;
}
