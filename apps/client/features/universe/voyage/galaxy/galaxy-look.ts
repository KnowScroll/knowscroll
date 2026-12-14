/**
 * What of a galaxy shows, and how strongly, at each distance (#928; the prototype's windows, map sections 2.3 to 2.5,
 * and its thrust, motion map row 17). Pure: every share is a smooth function of how big things are on screen and how
 * far the camera is, so nothing pops as a flight passes a threshold, and a still frame under reduced motion is the same
 * picture the moving one passes through.
 */
import { lerp, smooth } from '../../space/paint';
import type { GalaxyDistances } from './galaxy-stops';

/** How far the cluster's other stars step back while you are at a galaxy (owner, round 1: "neighbours dim"). */
export const NEIGHBOUR_DIM = 0.35;

export interface GalaxyLook {
  /** The galaxy's glow. */
  readonly haze: number;
  /** Its 3,600 points. */
  readonly points: number;
  /** The black hole, its lens and its card's button. */
  readonly hole: number;
  /** The galaxy's own stars (whole solar systems): gone by four times the galaxy stop. */
  readonly stars: number;
  /**
   * The names of the galaxy's stars as lights. Each fades out again as its own sun's radius grows past 8 to 13 points
   * ({@link lightNameShare}): from there it is a sun with planets, and the header names it.
   */
  readonly starNames: number;
  /** "The heart of …" under the hole: only while the hole is small, so it never sits on a grown disc. */
  readonly heartName: number;
  /** The galaxy's own name, from its cluster. */
  readonly galaxyName: number;
  /** The cluster's ordinary stars: whole at the cluster, stepped back inside the galaxy. */
  readonly neighbours: number;
}

/**
 * How much of each layer the moment of promotion lets show (`galaxy-moment.ts`): the galaxy is held back while its star
 * becomes it. All 1 once the galaxy is whole, which is what a galaxy at rest is.
 */
export interface LookShares {
  readonly haze: number;
  readonly points: number;
  readonly hole: number;
  /** The names of the galaxy's stars and of its heart. */
  readonly names: number;
  /** How far the cluster's other stars have stepped back toward their dimmed look: 0 whole, 1 as at the galaxy. */
  readonly dim: number;
}

const WHOLE: LookShares = { haze: 1, points: 1, hole: 1, names: 1, dim: 1 };

/** The camera's distance, and the galaxy's and the hole's radii on screen in layout points. */
export interface LookInput {
  readonly distance: number;
  readonly galaxyPx: number;
  readonly holePx: number;
  readonly distances: GalaxyDistances;
  /** Layers a moment holds back; absent at rest. */
  readonly shares?: LookShares;
}

/** `smooth` over the logarithm of a distance, so a share runs evenly across a flight that changes distance tenfold. */
const smoothLog = (from: number, to: number, value: number): number =>
  smooth(Math.log(from), Math.log(to), Math.log(Math.max(value, 1e-9)));

/**
 * How much of its light the cluster's other stars keep while the camera is in a galaxy, at `distance` from what it looks at:
 * {@link NEIGHBOUR_DIM} from the galaxy stop in, whole at the cluster stop, smooth in the log of the distance between.
 */
export const neighboursShare = (distance: number, distances: Pick<GalaxyDistances, 'galaxy' | 'cluster'>): number =>
  lerp(NEIGHBOUR_DIM, 1, smoothLog(distances.galaxy, distances.cluster, distance));

export function galaxyLook({ distance, galaxyPx, holePx, distances, shares = WHOLE }: LookInput): GalaxyLook {
  const stars = 1 - smooth(distances.galaxy * 1.6, distances.galaxy * 4, distance);
  return {
    haze:
      (1 - smooth(900, 7000, galaxyPx)) *
      smooth(0.5, 2, galaxyPx) *
      lerp(0.3, 1, smooth(distances.star * 3, distances.galaxy * 0.5, distance)) *
      shares.haze,
    points: lerp(0.6, 1, smooth(24, 50, galaxyPx)) * (1 - smooth(30000, 60000, galaxyPx)) * shares.points,
    hole: smooth(60, 120, galaxyPx) * shares.hole,
    stars,
    starNames: smooth(60, 110, galaxyPx) * stars * shares.names,
    heartName: smooth(60, 120, galaxyPx) * 0.9 * (1 - smooth(12, 30, holePx)) * shares.names,
    galaxyName: (1 - smooth(34, 70, galaxyPx)) * smooth(3.5, 7, galaxyPx),
    neighbours: lerp(1, neighboursShare(distance, distances), shares.dim),
  };
}

/**
 * How strongly a place's written name shows, from its size on screen (the prototype's rule: names fade with what they
 * name, never pop): a planet's from 9 to 13 points across.
 */
export const planetNameShare = (radiusPx: number): number => smooth(9, 13, 2 * radiusPx);

/** A star of the galaxy named as a light: gone as its sun's radius grows from 8 to 13 points (the prototype's `fa`). */
export const lightNameShare = (sunRadiusPx: number): number => 1 - smooth(8, 13, sunRadiusPx);

/**
 * The thrust of a flight (the prototype's): how fast the log of the distance changes, eased toward its target at 5 a
 * second, and toward 0 at rest. The edges of the sky close in by it. Always 0 under reduced motion.
 */
export function thrustStep(
  thrust: number,
  logDistanceRate: number,
  dt: number,
  flying: boolean,
  reducedMotion: boolean,
): number {
  if (reducedMotion) return 0;
  const target = flying ? Math.min(1, Math.abs(logDistanceRate) * 0.5) : 0;
  return thrust + (target - thrust) * Math.min(1, dt * 5);
}
