import { cuts } from '../../pen/marks.js';
import { clamp, TAU } from '../../pen/numbers.js';
import type { Pen } from '../../pen/pen.js';
import { INK, PAPER, RUST, YELLOW, YELLOW_RGB } from '../../pen/tones.js';
import type { DrawPiece } from '../look.js';
import { inked } from '../nature/edge.js';

/**
 * One red cell, `long` by `high` to either side of 0,0: a thick-rimmed disc hollowed in the middle, seen a little from
 * above. `edge` gives it the pale edge it needs when it lies alone.
 */
export function redCell(pen: Pen, long: number, high: number, thread: boolean, edge = true): void {
  pen.beginPath();
  pen.ellipse(0, 0, long, high, 0, 0, TAU);
  if (edge) inked(pen, long > 12 ? 2.4 : 1.6);
  else pen.stroke(INK, 1.4);
  pen.fill(thread ? YELLOW : RUST);
  // The hollow: a soft shade that deepens to the middle, no line round it.
  for (const share of [0.62, 0.46, 0.3]) {
    pen.save();
    pen.fade(0.14);
    pen.beginPath();
    pen.ellipse(long * 0.03, -high * 0.04, long * share, high * share * 0.86, 0, 0, TAU);
    pen.fill(INK);
    pen.restore();
  }
  pen.beginPath();
  pen.ellipse(long * 0.03, -high * 0.04, long * 0.54, high * 0.46, 0, Math.PI * 0.18, Math.PI * 0.72);
  pen.stroke(PAPER, 1.3);
  if (long < 16) return;
  cuts(pen, PAPER, [
    [-long * 0.8, -high * 0.24, long * 0.46, 1.8, -0.8],
    [-long * 0.56, -high * 0.56, long * 0.3, 1, -0.35],
    [long * 0.34, high * 0.78, long * 0.4, 1.2, -0.42],
  ]);
  cuts(pen, INK, [
    [long * 0.66, -high * 0.36, long * 0.34, 0.9, 1.25],
    [long * 0.76, -high * 0.2, long * 0.26, 0.8, 1.35],
    [-long * 0.56, high * 0.56, long * 0.32, 0.9, 0.5],
  ]);
}

/** A red blood cell, rocking a little as it rides. */
export const drawRedCell: DrawPiece = (pen, { width, height, time, seed, thread }) => {
  if (thread) pen.glow(0, 0, width * 0.62, YELLOW_RGB, 0.4);
  pen.save();
  pen.rotate(-0.16 + Math.sin(time * 1.1 + seed) * 0.05);
  redCell(pen, clamp(width / 2 - 3, 4, width), height / 2 - clamp(height * 0.08, 2.4, 9), thread);
  pen.restore();
};
