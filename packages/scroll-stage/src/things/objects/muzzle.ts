import { blob, line, shape, type Spot } from '../../pen/marks.js';
import { clamp } from '../../pen/numbers.js';
import type { Pen } from '../../pen/pen.js';
import { CREAM, INK, PAPER } from '../../pen/tones.js';
import { sweeps } from '../carve.js';
import { faded } from '../kit.js';
import type { Look } from '../look.js';

/** Where a shot has got to: from 0 as it goes off to 1 as the next one is about to. With time at rest it is going off. */
export const shot = (look: Look): number => (look.time * 0.55) % 1;

/** The flash at a muzzle: a ragged star of pale light. */
function flash(pen: Pen, x: number, y: number, size: number): void {
  const star: readonly Spot[] = [
    [0, -3],
    [9, -11],
    [10, -5],
    [23, -9],
    [16, -1],
    [28, 1],
    [15, 3],
    [20, 10],
    [9, 5],
    [8, 12],
    [0, 3],
  ];
  const spots = star.map(([px, py]) => [x + px * size, y + py * size] as const);
  shape(pen, spots, CREAM, 0);
  line(pen, [...spots, spots[0]!], INK, 0.9);
  blob(
    pen,
    [
      [x, y - 2],
      [x + 10 * size, y - 4 * size],
      [x + 15 * size, y],
      [x + 8 * size, y + 4 * size],
      [x, y + 2],
    ],
    PAPER,
  );
}

/**
 * What a shot does at the muzzle. The flash is brief; a glow and two strokes of the report stay, so that a firing gun
 * never looks like a quiet one.
 */
export function report(pen: Pen, [x, y]: Spot, age: number, size: number, ink: string): void {
  pen.glow(x + 4, y, 30 * size, [235, 216, 172], 0.75);
  faded(pen, clamp((0.5 - age) * 5), () => flash(pen, x, y, size * (1 + age * 0.7)));
  for (const side of [-1, 1])
    sweeps(pen, ink, [
      [
        [x + 8 * size, y + side * 14 * size],
        [x + 17 * size, y + side * 18 * size],
        [x + 27 * size, y + side * 19 * size],
        2 * size,
      ],
    ]);
}
