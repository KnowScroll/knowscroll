import { cuts, shape, type Spot } from '../../pen/marks.js';
import { series } from '../../pen/numbers.js';
import type { Pen } from '../../pen/pen.js';
import type { Tones } from '../../pen/tones.js';

/** A piece of wood: a black shape with edges that are not quite ruled. */
export function timber(pen: Pen, spots: readonly Spot[], { ink }: Tones): void {
  shape(pen, spots, ink, 0.35);
}

/** Grain along a board from `x, y`: long thin cuts that run across it, or up it when `upright`. */
export function grain(
  pen: Pen,
  board: { readonly x: number; readonly y: number; readonly length: number; readonly across: number },
  colour: string,
  upright = false,
): void {
  const { x, y, length, across } = board;
  const next = series(Math.trunc(x * 13 + y * 7 + length));
  cuts(
    pen,
    colour,
    Array.from({ length: Math.max(2, Math.round(across / 2.6)) }, (_, index) => {
      const offset = ((index + 0.5) / Math.max(2, Math.round(across / 2.6))) * across;
      const from = next() * length * 0.3;
      const run = length * (0.35 + next() * 0.35);
      return upright
        ? ([x + offset, y + from, run, 0.4, Math.PI / 2] as const)
        : ([x + from, y + offset, run, 0.4] as const);
    }),
  );
}

/** A turned leg from the floor at `x` up to `top`: beads and a swelling, as a lathe leaves them. */
export function turnedLeg(pen: Pen, x: number, top: number, width: number, { ink, cut }: Tones): void {
  const high = -top;
  const at = (up: number, wide: number): Spot => [x + wide * width, -up * high];
  const profile = [
    [0, 0.36],
    [0.07, 0.5],
    [0.13, 0.26],
    [0.5, 0.52],
    [0.72, 0.3],
    [0.78, 0.5],
    [0.82, 0.34],
    [0.84, 0.55],
    [1, 0.55],
  ] as const;
  shape(
    pen,
    [...profile.map(([up, wide]) => at(up, wide)), ...[...profile].reverse().map(([up, wide]) => at(up, -wide))],
    ink,
    0.15,
  );
  cuts(pen, cut, [
    [x - width * 0.18, -0.2 * high, 0.45 * high, 0.45, -Math.PI / 2],
    [x - width * 0.4, -0.86 * high, width * 0.8, 0.35],
    [x - width * 0.35, -0.08 * high, width * 0.7, 0.35],
  ]);
}
