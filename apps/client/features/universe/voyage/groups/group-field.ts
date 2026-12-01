import { BUBBLE_COLOURS } from '../../crossing/crossing-bubble';
import { seededRandom, TAU } from '../../space/paint';
import type { GroupSpot } from './group-layout';

/**
 * One supercluster drawn as points, in a unit ball (the mock's supercluster of round 7.3: "each a whole domain of
 * knowledge, its clusters strung along threads that drain toward one dense knot, with dark between"). The same id and the
 * same clusters give the same field. Pure: the three.js layer (`group-layer.ts`) only puts the arrays on the GPU, scaled
 * to the supercluster's radius and moved to its centre. The stars themselves are not here: the scene draws them at their
 * layout places, and this is only the structure round them.
 *
 * **The count is a constant.** A supercluster of one cluster and one of six are the same {@link GROUP_POINTS} points;
 * more clusters share them out more thinly. Nothing drawn shows how much was read (the same rule as the layout's radii).
 *
 * **Where the points go.** In shares of the count, and in this order of weight: the shape's own strands (the threads of
 * the mock, forked once, which give the supercluster its character whatever it holds), one thread from each cluster's
 * place draining to the central knot, the central knot, a small soft knot round each cluster's place, and a sparse haze.
 * A group with no cluster, or whose only cluster stands at the middle, has no cluster thread and no cluster knots: their
 * shares go to the strands and the central knot, so the count is the same.
 */

/** How many points one supercluster is. A few thousand at most: it is drawn as one `Points`. */
export const GROUP_POINTS = 3200;

/** The mock's four shapes of supercluster, by the number it gives them (shape 0 is round, then a wall, a tall plume, a flat fan). */
export const SHAPE_NAMES = ['round', 'wall', 'plume', 'fan'] as const;
export type GroupShape = 0 | 1 | 2 | 3;

/**
 * Of the shape's strands (`nm` in the mock): how many threads leave the middle, and how each shape squashes the
 * directions they take (x, y, z). The numbers are the mock's.
 */
const STRAND_COUNT: readonly number[] = [6, 4, 7, 5];
const SQUASH: readonly (readonly [number, number, number])[] = [
  [1, 0.8, 1],
  [1.25, 0.32, 1],
  [0.66, 1.2, 0.66],
  [1.3, 0.62, 0.5],
];

/**
 * The colours of each shape, from the mock's `SCOL` (shapes 1, 2 and 3: peach and pink, ice and violet, leaf and gold)
 * and, for shape 0, which the mock draws in its default palette, the web's own light colours (`BUBBLE_COLOURS`), so a
 * round supercluster is the same family as the web it sits in.
 */
const SHAPE_COLOURS: readonly (readonly string[])[] = [
  BUBBLE_COLOURS,
  ['#FFE9D0', '#FFB98A', '#FF9AC8'],
  ['#D8F4FF', '#8AD0FF', '#B0A4FF'],
  ['#E8FFD8', '#A8E89A', '#FFE48A'],
];
/** The share of the points of each of a shape's three colours: the mock's threads are 60, 26 and 14 per cent. */
const COLOUR_SHARES: readonly [number, number] = [0.6, 0.86];

/** The shares of the count each part is meant to take; a part that has nothing to draw gives its share away. */
const SHARE_STRANDS = 0.38;
const SHARE_THREADS = 0.3;
const SHARE_CENTRE = 0.1;
const SHARE_KNOTS = 0.14;
const SHARE_HAZE = 0.08;

/** How far a point strays from its thread, from the central knot and from a cluster's knot (shares of the radius; a gaussian's spread). */
const STRAND_SPREAD = 0.013;
const THREAD_SPREAD = 0.008;
const CENTRE_SPREAD = 0.05;
const KNOT_SPREAD = 0.035;
/** How far a cluster's thread bows sideways, as a share of its length. */
const THREAD_BOW = 0.18;
/** The haze fills this much of the ball (before the shape squashes it), so that it stays inside after the squash. */
const HAZE_REACH = 0.95;
/** A thread shorter than this (a cluster at the very middle) has no points of its own. */
const THREAD_LEAST = 1e-3;

/** A cluster's place in a supercluster, as offsets on the ground in shares of the supercluster's radius (the layout's `{x, z}`). */
export interface ClusterPlace {
  readonly x: number;
  readonly z: number;
}

/** The places of a supercluster's clusters, from the layout: each one's offset from the supercluster's centre over the supercluster's radius. */
export function clusterPlacesOf(supercluster: GroupSpot, clusters: readonly GroupSpot[]): ClusterPlace[] {
  return clusters.map((cluster) => ({
    x: (cluster.x - supercluster.x) / supercluster.radius,
    z: (cluster.z - supercluster.z) / supercluster.radius,
  }));
}

export interface GroupField {
  /** x, y, z of each point, in a ball of radius 1 (y up: the ground is y = 0). */
  readonly positions: Float32Array;
  /** r, g, b of each point, 0 to 1. */
  readonly colours: Float32Array;
  /** Each point's rank, 0 to 1: a share of the points is kept by keeping those under it, as the web's. */
  readonly ranks: Float32Array;
  /**
   * Whether the point turns with the slow turn of the structure: 1 for the shape's own strands and the haze, 0 for the
   * central knot, the cluster threads and the cluster knots, which stay where the layout put them, so a thread's end is
   * always at its cluster's place and its stars. The layer turns a point by the angle times this.
   */
  readonly turns: Float32Array;
  /** How many points each part has, in the order they are made: strands, cluster threads, central knot, cluster knots, haze. */
  readonly parts: readonly [number, number, number, number, number];
  /** Each point's size as a multiple of the layer's point size (knots are larger than haze). */
  readonly sizes: Float32Array;
  readonly count: number;
  readonly shape: GroupShape;
  /** Where each cluster's thread ends, in the same order as the clusters given: exactly the place given, on the ground. */
  readonly threadEnds: readonly (readonly [number, number, number])[];
}

type Triple = readonly [number, number, number];

const hexToUnit = (hex: string): Triple => [
  parseInt(hex.slice(1, 3), 16) / 255,
  parseInt(hex.slice(3, 5), 16) / 255,
  parseInt(hex.slice(5, 7), 16) / 255,
];
const PALETTES: readonly (readonly Triple[])[] = SHAPE_COLOURS.map((colours) => colours.map(hexToUnit));

/** Which of the four shapes a supercluster has, from its id alone: the same id is always the same shape. */
export function shapeOf(id: string): GroupShape {
  return Math.floor(seededRandom(`group-shape:${id}`)() * 4) as GroupShape;
}

const unit = (v: Triple): Triple => {
  const length = Math.hypot(...v) || 1;
  return [v[0] / length, v[1] / length, v[2] / length];
};
const cross = (a: Triple, b: Triple): Triple => [
  a[1] * b[2] - a[2] * b[1],
  a[2] * b[0] - a[0] * b[2],
  a[0] * b[1] - a[1] * b[0],
];
const distance = (a: Triple, b: Triple): number => Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2]);

/** The golden angle, as the layout's spirals and the mock's sunflower rule use. */
const GOLDEN_ANGLE = Math.PI * (3 - Math.sqrt(5));
/** The `n`th of `of` directions spread evenly on a sphere (the mock's `fib`). */
function sunflowerDirection(n: number, of: number): Triple {
  const y = 1 - (2 * (n + 0.5)) / of;
  const ring = Math.sqrt(Math.max(0, 1 - y * y));
  return [Math.cos(n * GOLDEN_ANGLE) * ring, y, Math.sin(n * GOLDEN_ANGLE) * ring];
}

/** One of the shape's own strands: leaves `from` along `along`, bending toward `across`, `length` long (the mock's `curve`). */
interface Strand {
  readonly from: Triple;
  readonly along: Triple;
  readonly across: Triple;
  readonly bend: number;
  readonly length: number;
}
const strandPoint = (strand: Strand, q: number): Triple => {
  const cosine = Math.cos(strand.bend * q);
  const sine = Math.sin(strand.bend * q);
  const reach = Math.pow(q, 0.9) * strand.length;
  return [
    strand.from[0] + reach * (strand.along[0] * cosine + strand.across[0] * sine),
    strand.from[1] + reach * (strand.along[1] * cosine + strand.across[1] * sine),
    strand.from[2] + reach * (strand.along[2] * cosine + strand.across[2] * sine),
  ];
};

/**
 * The shape's strands, as the mock makes them: `STRAND_COUNT[shape]` threads leave the middle in directions spread on a
 * sphere squashed by the shape, each forking once on its way out, the fork going off sideways.
 */
function strandsOf(shape: GroupShape, random: () => number): Strand[] {
  const count = STRAND_COUNT[shape]!;
  const squash = SQUASH[shape]!;
  const phase = shape * 0.37;
  const strands: Strand[] = [];
  for (let at = 0; at < count; at += 1) {
    const sunflower = sunflowerDirection(at, count);
    const along = unit([sunflower[0] * squash[0], sunflower[1] * squash[1], sunflower[2] * squash[2]]);
    const across = unit(cross(along, [0.3, 0.9, 0.3]));
    const main: Strand = {
      from: [0, 0, 0],
      along,
      across,
      bend: 0.8 + 0.6 * ((at * 0.618 + phase + random() * 0.2) % 1),
      length: 0.74 + 0.26 * ((at * 0.755 + phase + random() * 0.2) % 1),
    };
    const forkFrom = strandPoint(main, 0.34 + 0.3 * random());
    const sideways = cross(along, across);
    const fork: Strand = {
      from: forkFrom,
      along: unit([along[0] + 0.95 * sideways[0], along[1] + 0.95 * sideways[1], along[2] + 0.95 * sideways[2]]),
      across: [-across[0], -across[1], -across[2]],
      bend: 0.7,
      length: 0.42,
    };
    strands.push(main, fork);
  }
  return strands;
}

/**
 * Whole numbers that add up to `total` in the proportion of `weights` (cumulative rounding, so no point is lost or made
 * twice): the count of each part is exact and the field has exactly `total` points.
 */
function split(total: number, weights: readonly number[]): number[] {
  const sum = weights.reduce((acc, weight) => acc + weight, 0);
  if (sum <= 0) return weights.map(() => 0);
  let running = 0;
  let given = 0;
  return weights.map((weight) => {
    running += weight;
    const upTo = Math.round((total * running) / sum);
    const share = upTo - given;
    given = upTo;
    return share;
  });
}

/**
 * The field of the supercluster `id` with clusters at `clusters`, `total` points (a constant, {@link GROUP_POINTS},
 * unless a test says otherwise).
 */
export function groupField(id: string, clusters: readonly ClusterPlace[], total: number = GROUP_POINTS): GroupField {
  const shape = shapeOf(id);
  const squash = SQUASH[shape]!;
  // The haze is squashed the same way, scaled so that its widest side still reaches only `HAZE_REACH` of the ball.
  const widest = Math.max(...squash);
  const palette = PALETTES[shape]!;
  const positions = new Float32Array(total * 3);
  const colours = new Float32Array(total * 3);
  const ranks = new Float32Array(total);
  const sizes = new Float32Array(total);
  const turns = new Float32Array(total);
  let made = 0;
  // What `put` writes as `turns`: set by the part being made (the strands and haze turn, the rest are tied to the places).
  let turning = 1;

  const colourRandom = seededRandom(`group:${id}:colours`);
  const rankRandom = seededRandom(`group:${id}:ranks`);
  const put = (x: number, y: number, z: number, size: number) => {
    // Never outside the ball, so the supercluster is as wide as the radius it is scaled to.
    const length = Math.hypot(x, y, z);
    const keep = length > 1 ? 1 / length : 1;
    positions.set([x * keep, y * keep, z * keep], made * 3);
    const roll = colourRandom();
    colours.set(palette[roll < COLOUR_SHARES[0] ? 0 : roll < COLOUR_SHARES[1] ? 1 : 2]!, made * 3);
    ranks[made] = rankRandom();
    sizes[made] = size;
    turns[made] = turning;
    made += 1;
  };
  const gaussianOf = (random: () => number) => (): number =>
    Math.sqrt(-2 * Math.log(1 - random())) * Math.cos(TAU * random());

  // The places on the ground; each thread's length decides how many points it has.
  const ends: Triple[] = clusters.map((place) => [place.x, 0, place.z]);
  const centre: Triple = [0, 0, 0];
  const threadLengths = ends.map((end) => distance(end, centre));
  const hasThreads = threadLengths.some((length) => length > THREAD_LEAST);
  const hasKnots = clusters.length > 0;
  const [strandPoints, threadPoints, centrePoints, knotPoints, hazePoints] = split(total, [
    SHARE_STRANDS,
    hasThreads ? SHARE_THREADS : 0,
    SHARE_CENTRE,
    hasKnots ? SHARE_KNOTS : 0,
    SHARE_HAZE,
  ]) as [number, number, number, number, number];

  // The shape's own strands: points along each, more of them on the longer ones.
  const strandRandom = seededRandom(`group:${id}:strands`);
  const strandGaussian = gaussianOf(strandRandom);
  const strands = strandsOf(shape, strandRandom);
  split(
    strandPoints,
    strands.map((strand) => strand.length),
  ).forEach((count, index) => {
    const strand = strands[index]!;
    for (let at = 0; at < count; at += 1) {
      const q = 0.02 + strandRandom() * 0.98;
      const point = strandPoint(strand, q);
      // The threads are the thinnest at the middle and loosen as they go out, as the mock's do. The shape's squash that
      // chose their directions also shortens them (scaled so the widest side still reaches the ball), so a wall is flat
      // and a plume narrow, not only turned a little that way.
      const spread = STRAND_SPREAD * (1 + q);
      put(
        (point[0] * squash[0]) / widest + strandGaussian() * spread,
        (point[1] * squash[1]) / widest + strandGaussian() * spread,
        (point[2] * squash[2]) / widest + strandGaussian() * spread,
        0.5 + strandRandom() * 0.7,
      );
    }
  });

  turning = 0;
  // One thread from each cluster's place to the central knot. More of its points lie near the knot: the threads drain into it.
  split(
    threadPoints,
    threadLengths.map((length) => (length > THREAD_LEAST ? length : 0)),
  ).forEach((count, index) => {
    const random = seededRandom(`group:${id}:thread:${index}`);
    const gaussian = gaussianOf(random);
    const from = ends[index]!;
    const length = threadLengths[index]!;
    // A direction across the thread, squashed by the shape (a wall's threads bow within the wall), for its bow.
    const along = unit([centre[0] - from[0], centre[1] - from[1], centre[2] - from[2]]);
    let across: Triple = [random() - 0.5, random() - 0.5, random() - 0.5];
    const dot = across[0] * along[0] + across[1] * along[1] + across[2] * along[2];
    across = unit([across[0] - dot * along[0], across[1] - dot * along[1], across[2] - dot * along[2]]);
    const bow = (0.5 + random() * 0.5) * THREAD_BOW * length;
    for (let at = 0; at < count; at += 1) {
      // 0 at the cluster, 1 at the middle; the power puts the points thicker toward the middle.
      const s = Math.pow(random(), 0.6);
      const swing = Math.sin(Math.PI * s) * bow;
      put(
        from[0] + (centre[0] - from[0]) * s + across[0] * squash[0] * swing + gaussian() * THREAD_SPREAD,
        from[1] + (centre[1] - from[1]) * s + across[1] * squash[1] * swing + gaussian() * THREAD_SPREAD,
        from[2] + (centre[2] - from[2]) * s + across[2] * squash[2] * swing + gaussian() * THREAD_SPREAD,
        0.5 + random() * 0.7,
      );
    }
  });

  // The one dense knot at the middle.
  const centreRandom = seededRandom(`group:${id}:centre`);
  const centreGaussian = gaussianOf(centreRandom);
  for (let at = 0; at < centrePoints; at += 1)
    put(
      centreGaussian() * CENTRE_SPREAD * squash[0],
      centreGaussian() * CENTRE_SPREAD * squash[1],
      centreGaussian() * CENTRE_SPREAD * squash[2],
      0.7 + centreRandom() * 0.9,
    );

  // A small soft knot round each cluster's place, every cluster the same share.
  split(
    knotPoints,
    clusters.map(() => 1),
  ).forEach((count, index) => {
    const random = seededRandom(`group:${id}:knot:${index}`);
    const gaussian = gaussianOf(random);
    const at = ends[index]!;
    for (let n = 0; n < count; n += 1)
      put(
        at[0] + gaussian() * KNOT_SPREAD,
        at[1] + gaussian() * KNOT_SPREAD,
        at[2] + gaussian() * KNOT_SPREAD,
        0.6 + random() * 0.9,
      );
  });

  turning = 1;
  // The haze: a few faint points through the whole ball, in the shape's squash, so the dark between has some grain.
  const hazeRandom = seededRandom(`group:${id}:haze`);
  for (let at = 0; at < hazePoints; at += 1) {
    const direction = unit([hazeRandom() - 0.5, hazeRandom() - 0.5, hazeRandom() - 0.5]);
    const reach = Math.cbrt(hazeRandom()) * HAZE_REACH;
    put(
      (direction[0] * reach * squash[0]) / widest,
      (direction[1] * reach * squash[1]) / widest,
      (direction[2] * reach * squash[2]) / widest,
      0.4 + hazeRandom() * 0.4,
    );
  }

  return {
    positions,
    colours,
    ranks,
    sizes,
    turns,
    parts: [strandPoints, threadPoints, centrePoints, knotPoints, hazePoints],
    count: total,
    shape,
    threadEnds: ends,
  };
}
