import { cuts } from '../../pen/marks.js';
import { TAU } from '../../pen/numbers.js';
import type { Pen } from '../../pen/pen.js';
import { FLESH, INK, PAPER, YELLOW } from '../../pen/tones.js';
import { inked } from '../nature/edge.js';

/** Strokes the current path as a living wall: two black lines with the pale stuff between them. */
export function membrane(pen: Pen, thread: boolean, width = 6.4): void {
  inked(pen, width);
  pen.stroke(thread ? YELLOW : PAPER, width - 3.6);
  pen.stroke(INK, 0.9, [1.2, 5]);
}

/** One of the small bodies that work inside a cell: a bean with folds in it. */
export function mitochondrion(pen: Pen, x: number, y: number, turn: number, long = 7): void {
  pen.save();
  pen.translate(x, y);
  pen.rotate(turn);
  pen.beginPath();
  pen.ellipse(0, 0, long, long * 0.52, 0, 0, TAU);
  inked(pen, 1.4);
  pen.fill(FLESH);
  const fold = long / 7;
  cuts(pen, INK, [
    [-4.4 * fold, -0.6 * fold, 3.4 * fold, 0.6, 1.2],
    [-1 * fold, -1.2 * fold, 3.6 * fold, 0.6, 1.2],
    [2.4 * fold, -0.6 * fold, 3.2 * fold, 0.6, 1.2],
  ]);
  pen.restore();
}
