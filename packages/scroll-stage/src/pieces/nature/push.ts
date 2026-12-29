import { cuts, type Spot } from '../../pen/marks.js';
import type { DrawPiece } from '../look.js';
import { cutColour, edged, RIM } from '../rim.js';

/** A thick arrow that points down and bears down again and again: air on a piston, a weight, a hand. */
export const drawPush: DrawPiece = (pen, { width, height, time, thread, seed }) => {
  const half = width / 2 - RIM;
  const shaft = half * 0.42;
  const head = Math.min(height * 0.5, width * 0.62);
  // It gives a little and comes back, and never leaves its box.
  const give = Math.min(5, height * 0.06);
  const top = -height / 2 + RIM;
  const tip = height / 2 - RIM - give * (0.5 + 0.5 * Math.cos(time * 3));
  const neck = tip - head;
  const arrow: readonly Spot[] = [
    [-shaft, top],
    [shaft, top],
    [shaft, neck],
    [half, neck - head * 0.08],
    [0, tip],
    [-half, neck - head * 0.08],
    [-shaft, neck],
  ];
  edged(pen, arrow, thread, seed);
  const long = neck - top;
  if (long < 10) return;
  const colour = cutColour(thread);
  cuts(pen, colour, [
    [-shaft * 0.5, top + long * 0.12, long * 0.7, 1.3, Math.PI / 2],
    [shaft * 0.1, top + long * 0.06, long * 0.45, 1.1, Math.PI / 2],
  ]);
};
