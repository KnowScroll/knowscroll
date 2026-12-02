import { BUBBLE_COLOURS } from '../../crossing/crossing-bubble';
import { seededRandom, TAU } from '../../space/paint';
import {
  CLUSTER_PITCH,
  CLUSTER_RADIUS,
  SUPERCLUSTER_CAPACITY,
  SUPERCLUSTER_RADIUS,
  spiralPoint,
  type GroupSpot,
} from './group-layout';

/**
 * One supercluster drawn as points, in a unit ball (round 2, the mock's way: "each a whole domain of knowledge, its
 * clusters strung along threads that drain toward one dense knot, with dark between"). Pure: the three.js layer
 * (`group-layer.ts`) only puts the arrays on the GPU, scaled to the supercluster's radius and moved to its centre from the
 * layout. The stars themselves are not here: the scene draws them at their layout places.
 *
 * **The structure is the supercluster's, not what it holds.** A real supercluster is thousands of galaxies; a person's has
 * a star or two. So, as in the mock, almost all of it is scenery: threads, and clumps along them, seeded from the id
 * alone. A supercluster's clusters always stand at the same six places (the layout's spiral, {@link CLUSTER_SLOTS}), and
 * the structure runs a thread through every one of them whether a cluster stands there or not, so a supercluster of one
 * cluster and one of six are the same points in the same places: only the clumps where your clusters stand are lit
 * (`mine`). Nothing drawn shows how much was read, and a one-star group is a whole supercluster with its cluster at the
 * central knot. The owner's rule for scenery (#806, 2 December): dim, never named, tapped or counted.
 *
 * **What it is made of**, in this order:
 * - the shape's own threads (the mock's `strands`: a few curved threads out of the middle, each forking once, in one of
 *   four shapes), and one thread through each cluster place to the middle, on the ground where the clusters stand;
 * - the clumps: one dense knot at the middle, clumps strung along the threads (the mock's `sKnots`), and one at each
 *   cluster place. A clump is one soft glow and a few dots. A scenery clump never stands where a cluster's stars could
 *   ({@link CLEAR}): the stars, and the clump lit for them, are the only things there;
 * - round each cluster place, a cluster's scenery: small dim smudges, other galaxies that travel with it, shown only at
 *   that cluster's stop (the layer opens them). A cluster holds your stars directly (galaxies come later, owner 2
 *   December: "if we dont have 6 solar system we skip the galaxy level"), so these are never yours.
 */

/** The share of a full turn between neighbouring directions of a sunflower: the golden angle. */
const GOLDEN_ANGLE = Math.PI * (3 - Math.sqrt(5));
/** The mock's two irrational steps (`PHI`, `PLASTIC`): spread a strand's bend, length and clumps without clumping. */
const PHI = 0.6180339887;
const PLASTIC = 0.7548776662;
const frac = (value: number): number => value - Math.floor(value);

/** The mock's four shapes of supercluster, by the number it gives them (shape 0 is round, then a wall, a tall plume, a flat fan). */
export const SHAPE_NAMES = ['round', 'wall', 'plume', 'fan'] as const;
export type GroupShape = 0 | 1 | 2 | 3;

/** How many threads leave the middle of each shape (the mock's `nm`); each also forks once. */
const STRAND_COUNT: readonly number[] = [6, 4, 7, 5];
/**
 * How each shape squashes the directions its threads take (x, y, z), the mock's numbers. The mock looks at each
 * supercluster face-on through its own turn; this camera looks along the ground from 26.6 degrees up, so the wall's flat
 * side is turned to face it (its y and z swapped), and a fan is already thin in depth.
 */
const SQUASH: readonly (readonly [number, number, number])[] = [
  [1, 0.8, 1],
  [1.25, 1, 0.32],
  [0.66, 1.2, 0.66],
  [1.3, 0.62, 0.5],
];
/**
 * Every height is this share of what the shape gives. The camera frames a supercluster's ground disc, which it sees
 * foreshortened to under half; a structure as tall as it is wide would run off a wide screen's top and bottom.
 */
const HEIGHT_SHARE = 0.62;
/** How far an id turns its shape about the vertical, at most, either way: enough that two of one shape differ, not so much that a wall turns its edge to the camera. */
const YAW_MOST = 0.6;

/** The colours of each shape's threads, from the mock's `SCOL`; shape 0, drawn by the mock in its own light, takes the web's. */
const SHAPE_COLOURS: readonly (readonly string[])[] = [
  BUBBLE_COLOURS,
  ['#FFE9D0', '#FFB98A', '#FF9AC8'],
  ['#D8F4FF', '#8AD0FF', '#B0A4FF'],
  ['#E8FFD8', '#A8E89A', '#FFE48A'],
];
/** The share of the points of each of three colours: the mock's threads are 60, 26 and 14 per cent. */
const COLOUR_SHARES: readonly [number, number] = [0.6, 0.86];
/** A clump of yours: the warm light of the mock's own places. */
const MINE_GLOW = '#FFD08A';
const MINE_DOTS: readonly string[] = ['#FFF3D6', '#FFD9A0', '#FFC27A'];
/** A scenery clump: the mock draws every clump in its own warm light (`knotSprite`), whatever the shape's thread colours. */
const CLUMP_COLOURS: readonly string[] = BUBBLE_COLOURS;
/** A cluster's scenery: the mock's galaxies, violet and rose. */
const SMUDGE_GLOW = '#A98BE0';
const SMUDGE_DOTS: readonly string[] = ['#D8C2FF', '#F0B8E0', '#FFE2C8'];

/**
 * How many points of thread one supercluster has, whatever it holds. A phone draws a share of them (the layer keeps
 * `threadShare` by rank), about 2,400 over the mock's threads and the cluster places' (the mock has 1,150 over fewer); a
 * wide screen, where a supercluster is drawn larger, draws more of them so its threads are as solid.
 */
export const THREAD_POINTS = 6000;
/** How far a point strays from its thread (a share of the radius, a gaussian's spread), loosening outward as the mock's do. */
const THREAD_SPREAD = 0.012;
/** Clumps along a thread of the shape: the mock's 7 (5 on a plume) on a main thread, 3 on a fork. */
const CLUMPS_MAIN = 7;
const CLUMPS_PLUME = 5;
const CLUMPS_FORK = 3;
/**
 * The glow of a clump of size 1, as a radius in shares of the supercluster's: the mock's knot sprite is 2.5 of its cluster
 * radii (a fourteenth of a supercluster's) across, its glow 0.42 of that.
 */
const CLUMP_GLOW = 0.063;
/**
 * A clump is the mock's knot: 20 crisp dots packed tight round its glow (the mock's `|gauss| * 0.17` of the sprite, about
 * 0.012 of a supercluster's radius out on average, which a spread of 0.011 on each axis gives).
 */
const CLUMP_SPREAD = 0.011;
export const CLUMP_DOTS = 20;
/** The size of the clump at each cluster place, and of the middle knot (the mock's 1.7 for shape 0, 2.1 for the others). */
const PLACE_CLUMP = 1.45;
const CENTRE_CLUMP: readonly number[] = [1.7, 2.1, 2.1, 2.1];
/** A clump of yours glows over its stars: a little wider than a full cluster's stars stand. */
const MINE_GLOW_RADIUS = (CLUSTER_RADIUS * 0.85) / SUPERCLUSTER_RADIUS;
/**
 * No scenery clump stands nearer a cluster place than this, along the ground: a cluster's nominal radius and a little
 * more, so its stars are never under a clump that is not theirs.
 */
export const CLEAR = CLUSTER_RADIUS / SUPERCLUSTER_RADIUS + 0.02;
/** A cluster's thread goes on past its place by this share, so the cluster sits on a thread, not at its end. */
const PAST_PLACE = 1.22;
/** How far a cluster's thread bows sideways, as a share of its length. */
const PLACE_BOW = 0.12;

/**
 * Smudges round each cluster place: how many, how far out along the ground (from just past where a full cluster's
 * farthest star stands, 29.1, to a little beyond its radius) and how high above or below it, so that at the cluster's
 * stop they are round the stars on screen and never on them.
 */
export const SMUDGES = 28;
const SMUDGE_FROM = 31 / SUPERCLUSTER_RADIUS;
const SMUDGE_TO = (CLUSTER_RADIUS * 1.75) / SUPERCLUSTER_RADIUS;
const SMUDGE_HEIGHT = 0.09;
/** A smudge's glow (a radius in shares of the supercluster's), its dots, and their spread along and across it. */
const SMUDGE_GLOW_RADIUS = 0.017;
export const SMUDGE_DOTS_EACH = 14;
const SMUDGE_LONG = 0.008;
const SMUDGE_SHORT = 0.0028;

/** Not a cluster place: the `slots` of a point that belongs to none. */
export const NO_SLOT = -1;

/** A cluster's place in a supercluster, as offsets on the ground in shares of the supercluster's radius (the layout's `{x, z}`). */
export interface ClusterPlace {
  readonly x: number;
  readonly z: number;
}

/**
 * Where a supercluster's clusters stand, in the order they form: the layout's spiral (`placeGroups`), the same for every
 * supercluster, in shares of its radius. The first is the middle.
 */
export const CLUSTER_SLOTS: readonly ClusterPlace[] = Array.from({ length: SUPERCLUSTER_CAPACITY }, (_, ordinal) => {
  const point = spiralPoint(ordinal, CLUSTER_PITCH);
  return { x: point.x / SUPERCLUSTER_RADIUS, z: point.z / SUPERCLUSTER_RADIUS };
});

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
   * A dot's size as a multiple of the layer's point size; a glow's radius in shares of the supercluster's radius (a glow
   * is drawn its true size, a dot a few pixels whatever the distance).
   */
  readonly sizes: Float32Array;
  /** 1 for a glow, 0 for a dot. */
  readonly glows: Float32Array;
  /** 1 for the glow and dots of a clump where one of your clusters stands. */
  readonly mine: Float32Array;
  /** 1 for a smudge of a cluster's scenery (shown only at that cluster's stop). */
  readonly smudges: Float32Array;
  /** 1 for a thread's dot: the dots a small screen draws fewer of. */
  readonly threads: Float32Array;
  /** The cluster place a point belongs to (its clump or its smudges), or {@link NO_SLOT}. */
  readonly slots: Float32Array;
  readonly count: number;
  readonly shape: GroupShape;
  /** How many points of each kind: thread dots, clumps (each a glow and {@link CLUMP_DOTS} dots), smudges (each a glow and {@link SMUDGE_DOTS_EACH} dots). */
  readonly parts: { readonly threadPoints: number; readonly clumps: number; readonly smudges: number };
  /** Every cluster place the structure runs a thread through, on the ground: the six slots, then any place past them. */
  readonly places: readonly (readonly [number, number, number])[];
}

type Triple = readonly [number, number, number];

const hexToUnit = (hex: string): Triple => [
  parseInt(hex.slice(1, 3), 16) / 255,
  parseInt(hex.slice(3, 5), 16) / 255,
  parseInt(hex.slice(5, 7), 16) / 255,
];
const PALETTES: readonly (readonly Triple[])[] = SHAPE_COLOURS.map((colours) => colours.map(hexToUnit));
const CLUMP_UNITS = CLUMP_COLOURS.map(hexToUnit);
const MINE_GLOW_UNIT = hexToUnit(MINE_GLOW);
const MINE_DOT_UNITS = MINE_DOTS.map(hexToUnit);
const SMUDGE_GLOW_UNIT = hexToUnit(SMUDGE_GLOW);
const SMUDGE_DOT_UNITS = SMUDGE_DOTS.map(hexToUnit);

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
const groundDistance = (a: Triple, b: Triple): number => Math.hypot(a[0] - b[0], a[2] - b[2]);

/** The `n`th of `of` directions spread evenly on a sphere (the mock's `fib`). */
function sunflowerDirection(n: number, of: number): Triple {
  const y = 1 - (2 * (n + 0.5)) / of;
  const ring = Math.sqrt(Math.max(0, 1 - y * y));
  return [Math.cos(n * GOLDEN_ANGLE) * ring, y, Math.sin(n * GOLDEN_ANGLE) * ring];
}

/** A thread: where it is at `q` (0 at its start, 1 at its end), and how long it is. */
interface Thread {
  readonly at: (q: number) => Triple;
  readonly length: number;
  /** Where its clumps are, as values of `q`, and each one's size. */
  readonly clumps: readonly { readonly q: number; readonly size: number }[];
}

/** One of the shape's own curved threads (the mock's `curve`): leaves `from` along `along`, bending toward `across`. */
function curvedThread(from: Triple, along: Triple, across: Triple, bend: number, length: number): Thread['at'] {
  return (q) => {
    const cosine = Math.cos(bend * q);
    const sine = Math.sin(bend * q);
    const reach = Math.pow(q, 0.9) * length;
    return [
      from[0] + reach * (along[0] * cosine + across[0] * sine),
      from[1] + reach * (along[1] * cosine + across[1] * sine),
      from[2] + reach * (along[2] * cosine + across[2] * sine),
    ];
  };
}

/** The clumps along a thread of `count`, at the mock's places and sizes (smaller toward the end). */
const clumpsAlong = (count: number, seed: number): Thread['clumps'] =>
  Array.from({ length: count }, (_, at) => {
    const q = (at + 0.62) / count;
    return { q, size: 1.35 - 0.5 * q + 0.3 * frac((seed * 7 + at) * PLASTIC) };
  });

/** Turns a point about the vertical axis by `yaw`, and lowers it to {@link HEIGHT_SHARE} of its height. */
const placed = (point: Triple, yaw: number): Triple => {
  const [cosine, sine] = [Math.cos(yaw), Math.sin(yaw)];
  return [point[0] * cosine + point[2] * sine, point[1] * HEIGHT_SHARE, -point[0] * sine + point[2] * cosine];
};

/** The shape's own threads (the mock's `mkSuper`): `STRAND_COUNT` threads out of the middle, each forking once. */
function shapeThreads(shape: GroupShape, random: () => number, yaw: number): Thread[] {
  const count = STRAND_COUNT[shape]!;
  const squash = SQUASH[shape]!;
  const phase = shape * 0.37;
  const threads: Thread[] = [];
  for (let at = 0; at < count; at += 1) {
    const sunflower = sunflowerDirection(at, count);
    const along = unit([sunflower[0] * squash[0], sunflower[1] * squash[1], sunflower[2] * squash[2]]);
    const across = unit(cross(along, [0.3, 0.9, 0.3]));
    // The mock's own numbers, nudged a little by the id so two superclusters of one shape are not the same.
    const bend = 0.8 + 0.6 * frac(at * PHI + phase + random() * 0.2);
    const length = 0.74 + 0.26 * frac(at * PLASTIC + phase + random() * 0.2);
    const main = curvedThread([0, 0, 0], along, across, bend, length);
    const sideways = cross(along, across);
    const forkAlong = unit([
      along[0] + 0.95 * sideways[0],
      along[1] + 0.95 * sideways[1],
      along[2] + 0.95 * sideways[2],
    ]);
    const fork = curvedThread(
      main(0.34 + 0.3 * frac(at * PLASTIC + 0.2 + phase + random() * 0.1)),
      forkAlong,
      [-across[0], -across[1], -across[2]],
      0.7,
      0.42,
    );
    threads.push(
      { at: (q) => placed(main(q), yaw), length, clumps: clumpsAlong(shape === 2 ? CLUMPS_PLUME : CLUMPS_MAIN, at) },
      { at: (q) => placed(fork(q), yaw), length: 0.42, clumps: clumpsAlong(CLUMPS_FORK, at + count) },
    );
  }
  return threads;
}

/**
 * The thread through a cluster place: from the middle, through the place (exactly), and a little past it, on the ground,
 * bowing to one side and back so it reads as one of the shape's threads. Its clumps: one part way out (dropped where a
 * cluster's stars could be, as every scenery clump is).
 */
function placeThread(place: Triple, random: () => number): Thread {
  const distance = Math.hypot(place[0], place[2]);
  const reach = Math.min(distance * PAST_PLACE, 0.97);
  const toPlace = distance / reach;
  const side: Triple = distance > 0 ? [-place[2] / distance, 0, place[0] / distance] : [1, 0, 0];
  const bow = (random() < 0.5 ? -1 : 1) * PLACE_BOW * reach;
  const lift = (random() - 0.5) * 0.08;
  return {
    at: (q) => {
      const along = (q * reach) / Math.max(distance, 1e-6);
      // Zero at the middle and at the place, so the thread goes through the place itself; past it, a gentle swing back.
      const swing = Math.sin((Math.PI * q) / toPlace);
      return [place[0] * along + side[0] * bow * swing, lift * swing, place[2] * along + side[2] * bow * swing];
    },
    length: reach,
    clumps: [{ q: toPlace * 0.5, size: 1.1 }],
  };
}

/**
 * Whole numbers that add up to `total` in the proportion of `weights` (cumulative rounding, so no point is lost or made
 * twice).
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
 * Every place the structure runs a thread through: the six slots, then any cluster past them (the layout keeps its spiral).
 * Past the six the layout is not proven for: the eighth cluster's place is at the ball's edge and later ones beyond it, so
 * their threads stop short and their clumps are drawn on the edge, off their stars. A catalogue that makes such groups
 * needs a new layout version first (`SUPERCLUSTER_CAPACITY`).
 */
function placesOf(clusters: readonly ClusterPlace[]): Triple[] {
  const beyond = clusters.slice(CLUSTER_SLOTS.length);
  return [...CLUSTER_SLOTS, ...beyond].map((place) => [place.x, 0, place.z] as const);
}

/** The field of the supercluster `id` whose clusters stand at `clusters` (the layout's places, in the order they formed). */
export function groupField(id: string, clusters: readonly ClusterPlace[]): GroupField {
  const shape = shapeOf(id);
  const random = seededRandom(`group:${id}:shape`);
  const yaw = (random() * 2 - 1) * YAW_MOST;
  const places = placesOf(clusters);
  // A place is yours while a cluster stands there; the structure is the same either way.
  const isMine = (slot: number): boolean => slot < clusters.length;

  const threads = [...shapeThreads(shape, random, yaw), ...places.slice(1).map((place) => placeThread(place, random))];

  // The clumps: the middle, along the threads where no cluster's stars could be, and one at each place past the middle.
  interface Clump {
    readonly at: Triple;
    readonly size: number;
    readonly slot: number;
  }
  const clumps: Clump[] = [{ at: [0, 0, 0], size: CENTRE_CLUMP[shape]!, slot: 0 }];
  for (const thread of threads)
    for (const clump of thread.clumps) {
      const at = thread.at(clump.q);
      if (places.some((place) => groundDistance(at, place) < CLEAR)) continue;
      clumps.push({ at, size: clump.size, slot: NO_SLOT });
    }
  places.slice(1).forEach((place, index) => clumps.push({ at: place, size: PLACE_CLUMP, slot: index + 1 }));

  // The smudges round each place, never where another place's stars could be.
  const smudgeAt: { at: Triple; slot: number; turn: number; tilt: number }[] = [];
  places.forEach((place, slot) => {
    const placeRandom = seededRandom(`group:${id}:smudges:${slot}`);
    for (let made = 0; made < SMUDGES; made += 1) {
      let at: Triple = place;
      // A few tries for a spot clear of the other places; the last try is kept, whatever it is, so the count is constant.
      for (let tries = 0; tries < 24; tries += 1) {
        const angle = placeRandom() * TAU;
        const out = SMUDGE_FROM + Math.sqrt(placeRandom()) * (SMUDGE_TO - SMUDGE_FROM);
        at = [
          place[0] + Math.cos(angle) * out,
          (placeRandom() - 0.5) * 2 * SMUDGE_HEIGHT,
          place[2] + Math.sin(angle) * out,
        ];
        if (places.every((other, index) => index === slot || groundDistance(at, other) >= CLEAR)) break;
      }
      smudgeAt.push({ at, slot, turn: placeRandom() * Math.PI, tilt: (placeRandom() - 0.5) * 0.6 });
    }
  });

  const count = THREAD_POINTS + clumps.length * (1 + CLUMP_DOTS) + smudgeAt.length * (1 + SMUDGE_DOTS_EACH);
  const positions = new Float32Array(count * 3);
  const colours = new Float32Array(count * 3);
  const ranks = new Float32Array(count);
  const sizes = new Float32Array(count);
  const glows = new Float32Array(count);
  const mine = new Float32Array(count);
  const smudges = new Float32Array(count);
  const threadDots = new Float32Array(count);
  const slots = new Float32Array(count).fill(NO_SLOT);
  let made = 0;
  const rankRandom = seededRandom(`group:${id}:ranks`);
  const put = (
    at: Triple,
    colour: Triple,
    size: number,
    kind: { glow?: boolean; mine?: boolean; smudge?: boolean; thread?: boolean; slot?: number } = {},
  ) => {
    // Never outside the ball, so the supercluster is as wide as the radius it is scaled to.
    const length = Math.hypot(at[0], at[1], at[2]);
    const keep = length > 1 ? 1 / length : 1;
    positions.set([at[0] * keep, at[1] * keep, at[2] * keep], made * 3);
    colours.set(colour, made * 3);
    ranks[made] = rankRandom();
    sizes[made] = size;
    glows[made] = kind.glow === true ? 1 : 0;
    mine[made] = kind.mine === true ? 1 : 0;
    smudges[made] = kind.smudge === true ? 1 : 0;
    threadDots[made] = kind.thread === true ? 1 : 0;
    if (kind.slot !== undefined) slots[made] = kind.slot;
    made += 1;
  };
  const gaussianOf = (source: () => number) => (): number =>
    Math.sqrt(-2 * Math.log(1 - source())) * Math.cos(TAU * source());
  const palette = PALETTES[shape]!;
  const colourRandom = seededRandom(`group:${id}:colours`);
  const paletteColour = (from: readonly Triple[]): Triple => {
    const roll = colourRandom();
    return from[roll < COLOUR_SHARES[0] ? 0 : roll < COLOUR_SHARES[1] ? 1 : 2]!;
  };

  // The threads' dots, more of them on the longer threads, loosening as they go out.
  const threadRandom = seededRandom(`group:${id}:threads`);
  const threadGaussian = gaussianOf(threadRandom);
  split(
    THREAD_POINTS,
    threads.map((thread) => thread.length),
  ).forEach((share, index) => {
    const thread = threads[index]!;
    for (let at = 0; at < share; at += 1) {
      const q = 0.02 + threadRandom() * 0.98;
      const point = thread.at(q);
      const spread = THREAD_SPREAD * (1 + q);
      put(
        [
          point[0] + threadGaussian() * spread,
          point[1] + threadGaussian() * spread,
          point[2] + threadGaussian() * spread,
        ],
        paletteColour(palette),
        0.7 + threadRandom() * 0.7,
        { thread: true },
      );
    }
  });

  // The clumps: a glow and its dots. Yours are warm and glow over your stars; the rest are scenery.
  const clumpRandom = seededRandom(`group:${id}:clumps`);
  const clumpGaussian = gaussianOf(clumpRandom);
  for (const clump of clumps) {
    const yours = clump.slot !== NO_SLOT && isMine(clump.slot);
    const kind = { mine: yours, ...(clump.slot === NO_SLOT ? {} : { slot: clump.slot }) };
    // Lit, a clump is never narrower than the scenery clump it would be (the middle knot of a wall, plume or fan is wider).
    const glow = CLUMP_GLOW * clump.size;
    put(clump.at, yours ? MINE_GLOW_UNIT : CLUMP_UNITS[0]!, yours ? Math.max(MINE_GLOW_RADIUS, glow) : glow, {
      ...kind,
      glow: true,
    });
    const spread = CLUMP_SPREAD * clump.size;
    for (let dot = 0; dot < CLUMP_DOTS; dot += 1)
      put(
        [
          clump.at[0] + clumpGaussian() * spread,
          clump.at[1] + clumpGaussian() * spread * 0.8,
          clump.at[2] + clumpGaussian() * spread,
        ],
        paletteColour(yours ? MINE_DOT_UNITS : CLUMP_UNITS),
        1 + clumpRandom() * 1.1,
        kind,
      );
  }

  // The smudges: a small violet glow, and a few dots along a short tilted line, as a galaxy seen from afar.
  const smudgeRandom = seededRandom(`group:${id}:smudge-dots`);
  const smudgeGaussian = gaussianOf(smudgeRandom);
  for (const smudge of smudgeAt) {
    const kind = { smudge: true, slot: smudge.slot };
    const scale = 0.6 + smudgeRandom() * 0.8;
    put(smudge.at, SMUDGE_GLOW_UNIT, SMUDGE_GLOW_RADIUS * scale, { ...kind, glow: true });
    const along: Triple = [Math.cos(smudge.turn), smudge.tilt, Math.sin(smudge.turn)];
    const across: Triple = [-Math.sin(smudge.turn), 0, Math.cos(smudge.turn)];
    for (let dot = 0; dot < SMUDGE_DOTS_EACH; dot += 1) {
      // Most of a galaxy's light is near its core.
      const long = smudgeGaussian() * SMUDGE_LONG * scale * (dot < 4 ? 0.3 : 1);
      const short = smudgeGaussian() * SMUDGE_SHORT * scale;
      put(
        [
          smudge.at[0] + along[0] * long + across[0] * short,
          smudge.at[1] + along[1] * long,
          smudge.at[2] + along[2] * long + across[2] * short,
        ],
        paletteColour(SMUDGE_DOT_UNITS),
        // Fine specks: they are seen only up close, at their cluster's stop.
        0.35 + smudgeRandom() * 0.35,
        kind,
      );
    }
  }

  return {
    positions,
    colours,
    ranks,
    sizes,
    glows,
    mine,
    smudges,
    threads: threadDots,
    slots,
    count,
    shape,
    parts: { threadPoints: THREAD_POINTS, clumps: clumps.length, smudges: smudgeAt.length },
    places,
  };
}
