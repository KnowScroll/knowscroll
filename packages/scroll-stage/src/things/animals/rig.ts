import { blob, limb, shape, type Spot } from '../../pen/marks.js';
import { clamp, mix, TAU } from '../../pen/numbers.js';
import type { Pen } from '../../pen/pen.js';
import { WARM } from '../../pen/tones.js';

/** The legs on the far side of an animal are a shade lighter, so that all four are counted. */
export const FAR = WARM[3];

export interface Leg {
  /** Where the leg leaves the body, and where its foot is now. */
  readonly hip: Spot;
  readonly foot: Spot;
  /** The two bones of the part that is seen. */
  readonly upper: number;
  readonly lower: number;
  /** Which way the joint between them points: a knee of a fore leg forward (1), a hock back (-1). */
  readonly bend: 1 | -1;
  /** How thick it is at the hip, the joint and the foot. */
  readonly widths: readonly [hip: number, joint: number, foot: number];
  readonly end: 'paw' | 'hoof';
  readonly colour: string;
}

/** Where the joint must be for two bones of these lengths to reach from the hip to the foot. */
function jointOf({ hip, foot, upper, lower, bend }: Leg): Spot {
  const dx = foot[0] - hip[0];
  const dy = foot[1] - hip[1];
  const reach = clamp(Math.hypot(dx, dy), Math.abs(upper - lower) + 0.01, upper + lower - 0.01);
  const open = Math.acos((upper * upper + reach * reach - lower * lower) / (2 * upper * reach));
  const angle = Math.atan2(dy, dx) - open * bend;
  return [hip[0] + Math.cos(angle) * upper, hip[1] + Math.sin(angle) * upper];
}

export function drawLeg(pen: Pen, leg: Leg): void {
  const { hip, foot, widths, end, colour } = leg;
  const joint = jointOf(leg);
  const ankle: Spot = [foot[0], foot[1] - widths[2] * 0.45];
  limb(pen, hip, joint, widths[0], widths[1], colour);
  limb(pen, joint, ankle, widths[1], widths[2], colour);
  const [x, y] = foot;
  const size = widths[2];
  if (end === 'hoof') {
    shape(
      pen,
      [
        [x - size * 0.5, y - size * 0.9],
        [x + size * 0.5, y - size * 0.9],
        [x + size * 0.95, y],
        [x - size * 0.6, y],
      ],
      colour,
      0,
    );
    return;
  }
  blob(
    pen,
    [
      [x - size * 0.6, y - size * 0.55],
      [x + size * 0.2, y - size],
      [x + size * 1.15, y - size * 0.6],
      [x + size * 1.3, y],
      [x - size * 0.5, y],
    ],
    colour,
  );
}

export interface Stride {
  /** Where the animal is in its stride, from 0 to 1. */
  readonly phase: number;
  /** 0 it stands, 1 it goes. */
  readonly go: number;
  /** How far a foot travels under the body, and how high it is lifted on the way back. */
  readonly length: number;
  readonly lift: number;
  /** The share of the stride for which a foot is on the ground. */
  readonly duty: number;
}

/** Where a foot is: on the ground going back under the body, or in the air coming forward. `offset` is when its turn comes. */
export function footAt(rest: Spot, { phase, go, length, lift, duty }: Stride, offset: number): Spot {
  const turn = (((phase + offset) % 1) + 1) % 1;
  if (turn < duty) return [rest[0] + length * (0.5 - turn / duty) * go, rest[1]];
  const swing = (turn - duty) / (1 - duty);
  const x = rest[0] + length * mix(-0.5, 0.5, swing * swing * (3 - 2 * swing)) * go;
  return [x, rest[1] - Math.sin(swing * Math.PI) * lift * go];
}

/** The place in the stride that keeps a planted foot still on the ground; an animal that goes nowhere holds `held`. */
export const phaseOf = (travelled: number, moving: number, length: number, duty: number, held: number): number =>
  moving > 0 ? ((travelled * duty) / length) % 1 : held;

/** The back rises and falls twice in each stride. */
export const bob = ({ phase, go }: Stride, height: number): number => -Math.abs(Math.sin(phase * TAU)) * height * go;

/** One pose on its way to another, point by point. */
export const between = (from: readonly Spot[], to: readonly Spot[], share: number): Spot[] =>
  from.map((spot, index): Spot => {
    const other = to[index] ?? spot;
    return [mix(spot[0], other[0], share), mix(spot[1], other[1], share)];
  });

export const towards = (from: Spot, to: Spot, share: number): Spot => [
  mix(from[0], to[0], share),
  mix(from[1], to[1], share),
];
