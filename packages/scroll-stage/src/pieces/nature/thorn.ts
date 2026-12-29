import type { Spot } from '../../pen/marks.js';
import { INK, PAPER, WARM, YELLOW, YELLOW_RGB } from '../../pen/tones.js';
import type { DrawPiece } from '../look.js';
import { inked } from './edge.js';

/** A thorn broken from its stem: a broad torn foot at the top, hollow flanks and a hooked point at the bottom. */
export const drawThorn: DrawPiece = (pen, { width, height, thread }) => {
  const halfWide = width / 2 - 2;
  const halfHigh = height / 2 - 2;
  const at = (x: number, y: number): Spot => [x * halfWide, y * halfHigh];
  if (thread) pen.glow(0, 0, height * 0.55, YELLOW_RGB, 0.6);
  pen.beginPath();
  pen.moveTo(...at(-1, -0.86));
  for (const spot of [at(-0.62, -1), at(-0.22, -0.9), at(0.2, -1), at(0.56, -0.9), at(1, -0.94)]) pen.lineTo(...spot);
  pen.quadraticCurveTo(...at(0.2, -0.64), ...at(0.2, -0.06));
  pen.quadraticCurveTo(...at(0.16, 0.58), ...at(-0.66, 1));
  pen.quadraticCurveTo(...at(-0.24, 0.5), ...at(-0.34, -0.04));
  pen.quadraticCurveTo(...at(-0.42, -0.62), ...at(-1, -0.86));
  pen.closePath();
  inked(pen, 2.6);
  pen.fill(thread ? YELLOW : WARM[3]);
  // The torn bark of the foot, and one long light down the back of the point.
  const shine = thread ? INK : PAPER;
  for (const [from, through, to, thick] of [
    [at(-0.66, -0.85), at(0, -0.74), at(0.66, -0.85), 1.8],
    [at(-0.04, -0.58), at(0.04, 0.3), at(-0.34, 0.7), 1.2],
  ] as const) {
    pen.beginPath();
    pen.moveTo(...from);
    pen.quadraticCurveTo(...through, ...to);
    pen.stroke(shine, thick);
  }
};
