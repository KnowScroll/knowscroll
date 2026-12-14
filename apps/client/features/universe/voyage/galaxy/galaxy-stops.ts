/**
 * The stops of a galaxy and the camera's chains through them (#928: the developer gallery only). Pure and three-free. A
 * galaxy is a star that outgrew itself, drawn by the device inside the space the star already had, so nothing outside it
 * moves (the proposal's scale A): the galaxy is `STAR_REACH` across in radius, its stars (the old star's topics) are
 * whole solar systems drawn `starScale` of their size on its arms, and its sun became the black hole at its middle.
 *
 * The stops, outermost first: the cluster the star always stood in, the galaxy, and inside it one of its stars (then
 * one of that star's planets, then its ground) or the black hole ("the heart"), which is a stop of the galaxy and not a
 * level of its own (the prototype's `{lvl: 'galaxy', hole: true}`). A flight between two places neither of which holds
 * the other climbs to the stop that holds both and falls back (`peakOf`): two stars of the galaxy, or a star and the
 * heart, over the galaxy; two planets of one star over the star.
 */
import type { Vec3 } from '../../space/camera-rig';
import { orbitSpeedOf, type SpaceSystemDefinition } from '../../space/space-definition';
import type { Chain, ChainLink } from '../flight';
import { STAR_REACH } from '../groups/group-layout';
import {
  clusterStopDistance,
  focalOf,
  planetDistances,
  type GalaxyStopDistances,
  type ViewSize,
} from '../voyage-chains';
import type { DiscPoint } from './galaxy-shape';

/** Where the camera is in or round a galaxy. */
export type GalaxyStop = 'cluster' | 'galaxy' | 'heart' | 'star' | 'planet' | 'ground';

export interface GalaxyTarget {
  readonly stop: GalaxyStop;
  /** The star's ordinal at the `star`, `planet` and `ground` stops; null elsewhere. */
  readonly star: number | null;
  /** The planet's index in its star at the `planet` and `ground` stops; absent or null elsewhere. */
  readonly planet?: number | null;
}

/**
 * How a galaxy is drawn against what is round it. `a` (kept by the owner): the galaxy keeps the star's own reach and
 * its stars are a tenth of an ordinary star's size, so the galaxy stop is one more step of about ten, like the ladder's
 * others. `b` (the prototype's ratio, for comparison only): stars small enough that the galaxy stop is 432 times a star's.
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
/** A planet's radius in an ordinary solar system, scene units (`space-model.ts`). */
export const PLANET_RADIUS = 0.3;
/** At its stop a galaxy's radius spans this share of the short side (the prototype's 170 points on a 390-point phone). */
const GALAXY_SHARE = 170 / 390;
/** At its stop a star's reach spans this share of the short side. */
const STAR_SHARE = 0.3;
/** At the gallery's ground stop a planet's radius spans this share of the short side: the globe fills the screen. */
const GROUND_SHARE = 0.95;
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
export type GalaxyDistances = GalaxyStopDistances;

export function galaxyDistances(scale: GalaxyScale, size: ViewSize): GalaxyDistances {
  const galaxy = fitDistance(scale.radius, GALAXY_SHARE, size);
  const planet = planetDistances(PLANET_RADIUS * scale.starScale, size);
  // The voyage's ground is its own globe (`planet-close-up.ts`), which this gallery does not draw. Its "ground" is the
  // planet filling the screen, seen from outside its air.
  return {
    cluster: Math.max(clusterStopDistance(size), galaxy * CLUSTER_OVER_GALAXY),
    galaxy,
    heart: galaxy * HEART_OF_GALAXY,
    star: fitDistance(SYSTEM_REACH * scale.starScale, STAR_SHARE, size),
    planet: planet.planet,
    ground: fitDistance(PLANET_RADIUS * scale.starScale, GROUND_SHARE, size),
  };
}

/**
 * How far the camera stands from the star a galaxy was, before it outgrew it: the star's whole reach at a star's share of
 * the short side. The moment of promotion starts here and ends at the galaxy stop (`galaxy-moment.ts`).
 */
export const formerStarDistance = (size: ViewSize): number => fitDistance(SYSTEM_REACH, STAR_SHARE, size);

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

/**
 * Where a planet of a galaxy's star is on the unit disc at time `t`: its star's slot, plus its orbit (`buildSystem`'s
 * pivot turned by `-(startAngle + t * speed)`) at the star's scale.
 */
export function planetOnDisc(
  slot: DiscPoint,
  system: Pick<SpaceSystemDefinition, 'speed' | 'orbitFalloff' | 'planets'>,
  index: number,
  t: number,
  scale: GalaxyScale,
): DiscPoint {
  const planet = system.planets[index];
  if (planet === undefined) return slot;
  const angle = planet.startAngle + t * orbitSpeedOf(system, planet.orbitRadius);
  const reach = (planet.orbitRadius * scale.starScale) / scale.radius;
  return { x: slot.x + reach * Math.cos(angle), y: slot.y, z: slot.z + reach * Math.sin(angle) };
}

/** Where everything a chain passes through is this frame. */
export interface GalaxyPlaces {
  readonly cluster: Vec3;
  readonly galaxy: Vec3;
  /** Each star of the galaxy, by ordinal. */
  readonly stars: readonly Vec3[];
  /** Each star's planets, by ordinal and then index. */
  readonly planets: readonly (readonly Vec3[])[];
}

/** The chain of a target: its own links first (ground, planet, star or heart), then the galaxy's, then the cluster's. */
export function galaxyChain(target: GalaxyTarget, places: GalaxyPlaces, distances: GalaxyDistances): Chain {
  const link = (stop: GalaxyStop, point: Vec3): ChainLink => ({ distance: distances[stop], point });
  const outside = [link('galaxy', places.galaxy), link('cluster', places.cluster)];
  const star = places.stars[target.star ?? 0] ?? places.galaxy;
  const planet = places.planets[target.star ?? 0]?.[target.planet ?? 0] ?? star;
  switch (target.stop) {
    case 'cluster':
      return [link('cluster', places.cluster)];
    case 'galaxy':
      return outside;
    case 'heart':
      return [link('heart', places.galaxy), ...outside];
    case 'star':
      return [link('star', star), ...outside];
    case 'planet':
      return [link('planet', planet), link('star', star), ...outside];
    case 'ground':
      return [link('ground', planet), link('planet', planet), link('star', star), ...outside];
  }
}

/** The places that make a target, outermost first, as strings: two targets share a prefix as far as they share places. */
function pathOf(target: GalaxyTarget): string[] {
  switch (target.stop) {
    case 'cluster':
      return ['cluster'];
    case 'galaxy':
      return ['cluster', 'galaxy'];
    case 'heart':
      return ['cluster', 'galaxy', 'heart'];
    case 'star':
      return ['cluster', 'galaxy', `star ${target.star}`];
    case 'planet':
    case 'ground':
      return ['cluster', 'galaxy', `star ${target.star}`, `planet ${target.planet ?? 0}`];
  }
}

/** The stop each depth of {@link pathOf} is. */
const DEPTH_STOP: readonly GalaxyStop[] = ['cluster', 'galaxy', 'star', 'planet'];

/**
 * The distance of the stop that holds both ends of a flight when neither holds the other (the prototype's `peak`): two
 * stars of the galaxy, or a star and its heart, have the galaxy over them; two planets of one star, that star. Null when
 * one end holds the other (the cluster holds everything; a planet holds its ground).
 */
export function peakOf(from: GalaxyTarget, to: GalaxyTarget, distances: GalaxyDistances): number | null {
  const a = pathOf(from);
  const b = pathOf(to);
  let shared = 0;
  while (shared < a.length && shared < b.length && a[shared] === b[shared]) shared += 1;
  if (shared === a.length || shared === b.length) return null;
  return distances[DEPTH_STOP[shared - 1]!];
}

export const sameTarget = (a: GalaxyTarget, b: GalaxyTarget): boolean =>
  a.stop === b.stop && a.star === b.star && (a.planet ?? null) === (b.planet ?? null);

/** A short key for a target: the same for the same place, as the prototype's `seen` keys. */
export const targetKey = (target: GalaxyTarget): string => `${target.stop}:${target.star ?? ''}:${target.planet ?? ''}`;

/** One stop out: the ground to its planet, a planet to its star, a star or the heart to the galaxy, the galaxy to its cluster. */
export function stepOut(target: GalaxyTarget): GalaxyTarget | null {
  switch (target.stop) {
    case 'cluster':
      return null;
    case 'galaxy':
      return { stop: 'cluster', star: null };
    case 'heart':
    case 'star':
      return { stop: 'galaxy', star: null };
    case 'planet':
      return { stop: 'star', star: target.star };
    case 'ground':
      return { stop: 'planet', star: target.star, planet: target.planet ?? 0 };
  }
}

/**
 * One stop in: the cluster to the galaxy, the galaxy to the star `toward` points at (its ordinal; the first by default),
 * a star to its planet `toward`, a planet to its ground. Null on the ground and at the heart (its inside is the fall's).
 */
export function stepIn(target: GalaxyTarget, toward = 0): GalaxyTarget | null {
  switch (target.stop) {
    case 'cluster':
      return { stop: 'galaxy', star: null };
    case 'galaxy':
      return { stop: 'star', star: toward };
    case 'star':
      return { stop: 'planet', star: target.star, planet: toward };
    case 'planet':
      return { stop: 'ground', star: target.star, planet: target.planet ?? 0 };
    case 'heart':
    case 'ground':
      return null;
  }
}
