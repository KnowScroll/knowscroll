import { dot, line, ring, type Spot } from '../../pen/marks.js';
import { TAU } from '../../pen/numbers.js';
import { INK, PAPER, RUST, WARM } from '../../pen/tones.js';
import type { DrawPiece } from '../look.js';
import { cutColour, RIM } from '../rim.js';
import { circle, pierced, pin } from './metal.js';

/** The hand sweeps from low at the lower left, over the top, to high at the lower right. */
const LOW = TAU * 0.42;
const SWEEP = TAU * 0.66;

/** A dial in its case: the scale with its marks, the red end of it, and the hand. */
export const drawMeter: DrawPiece = (pen, { width, time, thread, is }) => {
  const radius = width / 2 - RIM;
  const face = radius * 0.8;
  const at = (angle: number, reach: number): Spot => [Math.cos(angle) * reach, Math.sin(angle) * reach];
  pierced(pen, circle(0, 0, radius), [], thread);
  if (radius > 14) ring(pen, 0, 0, radius * 0.9, 1, cutColour(thread));
  dot(pen, 0, 0, face, PAPER);
  ring(pen, 0, 0, face, 1.2, INK);
  if (radius > 16) {
    pen.beginPath();
    pen.arc(0, 0, face * 0.77, LOW + SWEEP * 0.76, LOW + SWEEP);
    pen.stroke(RUST, face * 0.14);
    pen.beginPath();
    pen.arc(0, 0, face * 0.86, LOW, LOW + SWEEP);
    pen.stroke(INK, 0.9);
  }
  const marks = radius < 22 ? 3 : 9;
  for (let mark = 0; mark < marks; mark += 1) {
    const angle = LOW + (mark / (marks - 1)) * SWEEP;
    const main = mark % ((marks - 1) / 2) === 0;
    line(pen, [at(angle, face * (main ? 0.64 : 0.74)), at(angle, face * 0.86)], INK, main ? 2 : 1);
  }
  const value = is('half') * 0.5 + is('high');
  // The hand is never quite still.
  const angle = LOW + value * SWEEP + Math.sin(time * 3.1) * 0.012;
  const thick = Math.max(1, radius * 0.06);
  const side = angle + TAU / 4;
  const tail = at(angle + TAU / 2, face * 0.18);
  pen.beginPath();
  pen.moveTo(...at(angle, face * 0.76));
  pen.lineTo(...at(side, thick));
  pen.lineTo(tail[0], tail[1]);
  pen.lineTo(...at(side + TAU / 2, thick));
  pen.closePath();
  pen.fill(INK);
  pin(pen, 0, 0, Math.max(1.8, radius * 0.13), thread);
  // Light on the glass.
  if (radius > 20) {
    pen.beginPath();
    pen.arc(0, 0, face * 0.66, TAU * 0.56, TAU * 0.68);
    pen.stroke(WARM[0], 1.6);
  }
};
