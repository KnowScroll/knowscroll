/**
 * What the sleeping core is drawn from, as numbers: the seams between the plates of a dark sphere, worked out once from
 * a seeded set of points on the sphere (a spherical Voronoi: each seam is where two plates are equally near), seen from
 * the front. Pure, so the picture (`empty-sky.tsx`) only scales and paints. After the design prototype's core
 * (`Universe.dc.html`, `CORE_*`): graphite plates, a little light leaking along some seams, nothing named or counted.
 */
import { seededRandom, TAU } from '../space/paint';

/** A point on the front of the sphere, seen from the front: x and y in the unit disc, y up. */
export type DiscPoint = readonly [number, number];

/** One seam: the visible stretch of the line between two plates, and how much light leaks along it, 0 to 1. */
export interface Seam {
  readonly points: readonly DiscPoint[];
  readonly light: number;
}

/** How many plates the sphere has, and how finely each seam is walked. */
export const PLATES = 30;
const SEAM_STEPS = 360;
/** A seam is walked only while the point is this far round to the front (z of the sphere), so it never meets the rim edge-on. */
const FRONT = 0.02;
/** A sample is on the seam of two plates when no other plate is nearer than they are, within this much. */
const TIE = 1e-9;
/** The sphere's own seed: every device draws the same core. */
const SEED = 'sleeping-core';

type Vec = readonly [number, number, number];

const dot = (a: Vec, b: Vec): number => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
const cross = (a: Vec, b: Vec): Vec => [
  a[1] * b[2] - a[2] * b[1],
  a[2] * b[0] - a[0] * b[2],
  a[0] * b[1] - a[1] * b[0],
];
const unit = (a: Vec): Vec => {
  const length = Math.hypot(a[0], a[1], a[2]);
  return [a[0] / length, a[1] / length, a[2] / length];
};

/** `count` points spread evenly over a sphere, each nudged a little so the plates are not a regular grid. */
function plateCentres(count: number, random: () => number): Vec[] {
  const golden = Math.PI * (3 - Math.sqrt(5));
  return Array.from({ length: count }, (_, n) => {
    const y = 1 - (2 * (n + 0.5)) / count;
    const ring = Math.sqrt(1 - y * y);
    const turn = n * golden + (random() - 0.5) * 0.5;
    return unit([Math.cos(turn) * ring + (random() - 0.5) * 0.18, y + (random() - 0.5) * 0.18, Math.sin(turn) * ring]);
  });
}

/**
 * The seams of the front of the sphere. For each pair of plates the line between them is a great circle; it is walked
 * in small steps, and a step belongs to the seam when no third plate is nearer. The visible runs are kept, each as one
 * polyline. How much light leaks along each is its own seeded number: most seams are dim, a few are not.
 */
function buildSeams(): readonly Seam[] {
  const random = seededRandom(SEED);
  const centres = plateCentres(PLATES, random);
  const seams: Seam[] = [];
  for (let first = 0; first < centres.length; first++) {
    for (let second = first + 1; second < centres.length; second++) {
      const a = centres[first]!;
      const b = centres[second]!;
      // The great circle of points equally near the two: perpendicular to a minus b.
      const normal = unit([a[0] - b[0], a[1] - b[1], a[2] - b[2]]);
      const spare: Vec = Math.abs(normal[0]) < 0.9 ? [1, 0, 0] : [0, 1, 0];
      const across = unit(cross(normal, spare));
      const along = cross(normal, across);
      const light = (() => {
        const draw = random();
        return draw < 0.4 ? 0.1 + draw * 0.3 : 0.35 + 0.65 * ((draw - 0.4) / 0.6);
      })();
      let run: DiscPoint[] = [];
      const flush = () => {
        if (run.length >= 2) seams.push({ points: run, light });
        run = [];
      };
      for (let step = 0; step < SEAM_STEPS; step++) {
        const turn = (step / SEAM_STEPS) * TAU;
        const at: Vec = [
          across[0] * Math.cos(turn) + along[0] * Math.sin(turn),
          across[1] * Math.cos(turn) + along[1] * Math.sin(turn),
          across[2] * Math.cos(turn) + along[2] * Math.sin(turn),
        ];
        const reach = dot(at, a);
        const onSeam =
          at[2] > FRONT && centres.every((other) => other === a || other === b || dot(at, other) <= reach + TIE);
        if (onSeam) run.push([Math.round(at[0] * 1000) / 1000, Math.round(at[1] * 1000) / 1000]);
        else flush();
      }
      flush();
    }
  }
  return seams;
}

let seams: readonly Seam[] | undefined;
/** The seams of the sleeping core, worked out on first use and the same every time. */
export function coreSeams(): readonly Seam[] {
  seams ??= buildSeams();
  return seams;
}

/** How bright a seam is drawn at rest, as the opacity of its thin line: faint everywhere, a little more where the light leaks. */
export function seamOpacity(light: number): number {
  return 0.08 + 0.36 * light;
}

/** An SVG path of the seams whose light falls in `[low, high)`, for a sphere of `radius` centred on the origin (y down). */
export function seamPath(radius: number, low: number, high: number): string {
  const at = (point: DiscPoint): string => `${(point[0] * radius).toFixed(1)} ${(-point[1] * radius).toFixed(1)}`;
  return coreSeams()
    .filter((seam) => seam.light >= low && seam.light < high)
    .map((seam) => `M${seam.points.map(at).join('L')}`)
    .join('');
}

/** The colours of the core, from the prototype: graphite plates, the warm light in the seams, a cool rim and a cool halo. */
export const CORE_COLOURS = {
  lit: '#39444D',
  body: '#1B2229',
  dark: '#070A0D',
  groove: '#04070A',
  seam: '#FF7D1F',
  seamHot: '#FFCF66',
  rim: '#4A8FAD',
  halo: '#5A94B3',
} as const;
