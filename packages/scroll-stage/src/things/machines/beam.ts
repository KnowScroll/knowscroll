import { cuts, line, ring, type Spot } from '../../pen/marks.js';
import type { Pen } from '../../pen/pen.js';
import { INK, PAPER } from '../../pen/tones.js';
import { cord, piece, turned, type Stuff } from '../kit.js';
import { bar, pin, polar } from './linkage.js';

export const PIVOT: Spot = [0, -198];
export const HALF = 90;
/** The rod of the parallel motion, and where its inner link hangs from the beam. */
const LINK = 30;
const INNER = 62;
/** The piston rod is this long from the crosshead to the piston. */
export const PISTON_ROD = 100;

/** The great cast beam on its pivot, deep in the middle where the strain is. */
export function drawBeam(pen: Pen, angle: number, stuff: Stuff): void {
  turned(pen, PIVOT[0], PIVOT[1], angle, () => {
    piece(
      pen,
      [
        [-HALF - 4, -5],
        [-50, -9],
        [-10, -13],
        [10, -13],
        [50, -9],
        [HALF + 4, -5],
        [HALF + 4, 5],
        [50, 9],
        [10, 13],
        [-10, 13],
        [-50, 9],
        [-HALF - 4, 5],
      ],
      stuff,
      0.2,
    );
    // The flanges of the casting and the lightening holes between them.
    for (const side of [-1, 1])
      cord(
        pen,
        [
          [-HALF, side * 2.6],
          [-48, side * 5.6],
          [0, side * 8.6],
          [48, side * 5.6],
          [HALF, side * 2.6],
        ],
        stuff.cut,
        0.9,
      );
    for (const x of [-62, -34, 34, 62]) ring(pen, x, 0, 3.2 - Math.abs(x) / 50, 0.9, stuff.cut);
  });
  pin(pen, PIVOT, 7.6, stuff);
}

/**
 * Watt's parallel motion: the links that let the end of a beam, which moves in an arc, drive a piston rod that must stay
 * upright. Returns the height of the crosshead, which the piston rod hangs from.
 */
export function parallelMotion(pen: Pen, angle: number, x: number, stuff: Stuff): number {
  const end = polar(PIVOT, angle + Math.PI, HALF);
  const inner = polar(PIVOT, angle + Math.PI, INNER);
  const across = end[0] - x;
  const head: Spot = [x, end[1] + Math.sqrt(LINK * LINK - across * across)];
  const corner: Spot = [head[0] + inner[0] - end[0], head[1] + inner[1] - end[1]];
  // The radius rod swings from a bracket on the column and holds the fourth corner.
  const anchor: Spot = [-12, PIVOT[1] + LINK];
  line(pen, [[-2, anchor[1]], anchor], INK, 7);
  bar(pen, anchor, corner, 3, stuff);
  bar(pen, end, head, 3.6, stuff);
  bar(pen, inner, corner, 3.6, stuff);
  bar(pen, head, corner, 3, stuff);
  pin(pen, end, 4.4, stuff);
  line(
    pen,
    [
      [head[0] - 7, head[1]],
      [head[0] + 7, head[1]],
    ],
    stuff.thread ? PAPER : stuff.cut,
    1.2,
  );
  return head[1];
}

/** The little pump the beam works on its way, which draws the water back to the boiler. */
export function pump(pen: Pen, angle: number, stuff: Stuff): void {
  const top = polar(PIVOT, angle, 44);
  bar(pen, top, [44, -46], 2.8, stuff);
  piece(
    pen,
    [
      [36, -52],
      [52, -52],
      [52, -10],
      [36, -10],
    ],
    stuff,
    0.2,
  );
  for (const y of [-52, -18])
    piece(
      pen,
      [
        [33, y - 3],
        [55, y - 3],
        [55, y + 2],
        [33, y + 2],
      ],
      stuff,
      0.1,
    );
  cuts(pen, stuff.cut, [[40, -22, 24, 0.7, -Math.PI / 2]]);
}
