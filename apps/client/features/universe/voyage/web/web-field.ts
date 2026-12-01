import { BUBBLE_COLOURS } from '../../crossing/crossing-bubble';
import { seededRandom, TAU } from '../../space/paint';

/**
 * The web your universe is at the web stop: a seeded 3D web of filaments and knots in a unit ball, as points (the mock's
 * `bubble`, a universe drawn as a web of light, made solid so the camera can fly into it). The same seed gives the same
 * web. Pure: the three.js layer (`web-layer.ts`) only puts the arrays on the GPU, scaled to the web's radius and moved to
 * your stars' place, so the web is made once however the universe changes.
 */

/** How many points the web is. A few thousand at most: it is drawn as one `Points`. */
export const WEB_POINTS = 5200;
/** The seed of your own web: the film seeds yours `you`, and so does the flat bubble (`outer-layer.tsx`). */
export const OWN_WEB_SEED = 'you';
/**
 * The knots (places where filaments meet) stand on a jittered grid of cells this wide (shares of the ball's radius), so
 * they fill the whole ball evenly, as a web fills the disc it is seen as; the first, your stars', is at the middle.
 */
const CELL = 0.3;
const JITTER = 1;
const KNOT_REACH = 1.0;
/** A knot joins its nearest neighbours, as far as this. */
const LINKS_PER_KNOT = 3;
const LINK_LONGEST = 0.62;
/** Of all the points, this share lies along filaments and the rest gathers round knots; your stars' knot takes extra. */
const FILAMENT_SHARE = 0.86;
const OWN_KNOT_WEIGHT = 3;
/** How far a point strays from its filament, and from its knot (shares of the radius; a gaussian's spread). */
const FILAMENT_SPREAD = 0.006;
const KNOT_SPREAD = 0.03;
/** How far a filament bows sideways, as a share of its length. */
const BOW = 0.1;
/** The points of each colour of the bubble: mostly cream, some amber, some pink (`BUBBLE_COLOURS`). */
const COLOUR_SHARES: readonly [number, number, number] = [0.5, 0.32, 0.18];

export interface WebField {
  /** x, y, z of each point, in a ball of radius 1. */
  readonly positions: Float32Array;
  /** r, g, b of each point, 0 to 1. */
  readonly colours: Float32Array;
  /** Each point's rank, 0 to 1: the web thins as the camera passes in by keeping the points under a rising share. */
  readonly ranks: Float32Array;
  readonly count: number;
}

type Triple = readonly [number, number, number];

const hexToUnit = (hex: string): Triple => [
  parseInt(hex.slice(1, 3), 16) / 255,
  parseInt(hex.slice(3, 5), 16) / 255,
  parseInt(hex.slice(5, 7), 16) / 255,
];
const COLOURS = BUBBLE_COLOURS.map(hexToUnit);

const distance = (a: Triple, b: Triple): number => Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2]);

/** The knots: the first at the middle (your stars), the rest one to a cell of a grid, each moved a seeded way within it. */
function knotsOf(random: () => number): Triple[] {
  const knots: Triple[] = [[0, 0, 0]];
  const span = Math.ceil(KNOT_REACH / CELL) + 1;
  // The grid is turned a seeded way, so no face of it lines up with the view and no straight rows show.
  const turn = random() * TAU;
  const lift = random() * TAU;
  const [cosT, sinT, cosL, sinL] = [Math.cos(turn), Math.sin(turn), Math.cos(lift), Math.sin(lift)];
  for (let i = -span; i <= span; i += 1)
    for (let j = -span; j <= span; j += 1)
      for (let k = -span; k <= span; k += 1) {
        const x = (i + (random() - 0.5) * JITTER) * CELL;
        const y = (j + (random() - 0.5) * JITTER) * CELL;
        const z = (k + (random() - 0.5) * JITTER) * CELL;
        const point: Triple = [
          x * cosT - z * sinT,
          y * cosL - (x * sinT + z * cosT) * sinL,
          y * sinL + (x * sinT + z * cosT) * cosL,
        ];
        // The cell at the middle is your stars' knot already.
        if (Math.hypot(...point) <= KNOT_REACH && Math.hypot(...point) >= CELL * 0.45) knots.push(point);
      }
  return knots;
}

/** The filaments: each knot to its nearest few, once each; your stars' knot always has at least three. */
function linksOf(knots: readonly Triple[]): [number, number][] {
  const links = new Map<string, [number, number]>();
  const join = (from: number, to: number) =>
    links.set(from < to ? `${from}:${to}` : `${to}:${from}`, from < to ? [from, to] : [to, from]);
  knots.forEach((knot, from) => {
    const near = knots
      .map((other, to) => ({ to, length: distance(knot, other) }))
      .filter((entry) => entry.to !== from && entry.length <= (from === 0 ? Infinity : LINK_LONGEST))
      .sort((a, b) => a.length - b.length);
    for (const entry of near.slice(0, from === 0 ? Math.max(LINKS_PER_KNOT, 4) : LINKS_PER_KNOT)) join(from, entry.to);
  });
  return [...links.values()];
}

/** The web for `seed`: `total` points. */
export function webField(seed: string = OWN_WEB_SEED, total: number = WEB_POINTS): WebField {
  const random = seededRandom(`web:${seed}`);
  const gaussian = (): number => Math.sqrt(-2 * Math.log(1 - random())) * Math.cos(TAU * random());
  const knots = knotsOf(random);
  const links = linksOf(knots);
  const positions = new Float32Array(total * 3);
  const colours = new Float32Array(total * 3);
  const ranks = new Float32Array(total);
  let made = 0;
  const put = (x: number, y: number, z: number) => {
    // Never outside the ball, so the web is as wide as the radius it is scaled to.
    const length = Math.hypot(x, y, z);
    const keep = length > 1 ? 1 / length : 1;
    positions.set([x * keep, y * keep, z * keep], made * 3);
    const roll = random();
    const colour = COLOURS[roll < COLOUR_SHARES[0] ? 0 : roll < COLOUR_SHARES[0] + COLOUR_SHARES[1] ? 1 : 2]!;
    colours.set(colour, made * 3);
    ranks[made] = random();
    made += 1;
  };

  const lengths = links.map(([from, to]) => distance(knots[from]!, knots[to]!));
  const lengthSum = lengths.reduce((sum, length) => sum + length, 0);
  const filamentPoints = Math.floor(total * FILAMENT_SHARE);
  links.forEach(([from, to], index) => {
    const a = knots[from]!;
    const b = knots[to]!;
    const length = lengths[index]!;
    const along: Triple = [(b[0] - a[0]) / length, (b[1] - a[1]) / length, (b[2] - a[2]) / length];
    // A direction across the filament, for its bow.
    let across: Triple = [random() - 0.5, random() - 0.5, random() - 0.5];
    const dot = across[0] * along[0] + across[1] * along[1] + across[2] * along[2];
    across = [across[0] - dot * along[0], across[1] - dot * along[1], across[2] - dot * along[2]];
    const norm = Math.hypot(...across) || 1;
    const bow = (random() - 0.5) * 2 * BOW * length;
    const count = Math.round((filamentPoints * length) / lengthSum);
    for (let at = 0; at < count && made < filamentPoints; at += 1) {
      const t = random();
      const swing = Math.sin(Math.PI * t) * bow;
      put(
        a[0] + (b[0] - a[0]) * t + (across[0] / norm) * swing + gaussian() * FILAMENT_SPREAD,
        a[1] + (b[1] - a[1]) * t + (across[1] / norm) * swing + gaussian() * FILAMENT_SPREAD,
        a[2] + (b[2] - a[2]) * t + (across[2] / norm) * swing + gaussian() * FILAMENT_SPREAD,
      );
    }
  });
  // The rest gathers round the knots, your stars' knot three times as thickly.
  const weights = knots.map((_, index) => (index === 0 ? OWN_KNOT_WEIGHT : 1));
  const weightSum = weights.reduce((sum, weight) => sum + weight, 0);
  while (made < total) {
    const roll = random() * weightSum;
    let running = 0;
    let knot = 0;
    for (; knot < knots.length - 1; knot += 1) {
      running += weights[knot]!;
      if (roll < running) break;
    }
    const centre = knots[knot]!;
    put(
      centre[0] + gaussian() * KNOT_SPREAD,
      centre[1] + gaussian() * KNOT_SPREAD,
      centre[2] + gaussian() * KNOT_SPREAD,
    );
  }
  return { positions, colours, ranks, count: total };
}
