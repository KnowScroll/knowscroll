import { line, shape, type Spot } from '../../pen/marks.js';
import type { Pen } from '../../pen/pen.js';
import type { Tones } from '../../pen/tones.js';

export type DrawCollar = (pen: Pen, tones: Tones) => void;

export const SHOULDERS: readonly Spot[] = [
  [-41, 3],
  [-37, -12],
  [-27, -20.6],
  [-14, -24],
  [-2, -20],
  [9, -18.4],
  [20, -17],
  [31, -10],
  [36, 3],
];
/** Narrower, for a woman or a child. */
export const SLIGHT: readonly Spot[] = [
  [-31, 3],
  [-28, -11],
  [-20, -19],
  [-11, -22],
  [-2, -18.6],
  [7, -17],
  [15, -15],
  [23, -8],
  [26, 3],
];
/** A white collar with a black edge. */
export function linen(pen: Pen, spots: readonly Spot[], tones: Tones): void {
  shape(pen, spots, tones.paper, 0.2);
  line(pen, [...spots, spots[0]!], tones.ink, 0.9);
}
