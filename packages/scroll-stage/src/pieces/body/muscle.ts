import { curve, type Spot } from '../../pen/marks.js';
import { mix } from '../../pen/numbers.js';
import type { Pen } from '../../pen/pen.js';
import { CREAM, INK, PAPER, RUST, YELLOW, YELLOW_RGB } from '../../pen/tones.js';
import type { DrawPiece, PieceLook } from '../look.js';
import { inked } from '../nature/edge.js';
import { along } from './along.js';

interface Belly {
  /** Half its length and half its thickness. */
  readonly long: number;
  readonly high: number;
}

/** Where a fibre runs at x: `lane` from -1 at the top of the belly to 1 at its foot. */
function fibre({ long, high }: Belly, lane: number, x: number): number {
  const share = Math.max(0, 1 - (x / long) ** 2);
  return lane * (high * share ** 0.72 + Math.min(3, high * 0.14));
}

function spindle(belly: Belly): Spot[] {
  const xs = [-1, -0.82, -0.55, -0.22, 0.14, 0.48, 0.8, 1].map((share) => share * belly.long);
  return [
    ...xs.map((x): Spot => [x, fibre(belly, -1, x)]),
    ...[...xs].reverse().map((x): Spot => [x, fibre(belly, 1, x)]),
  ];
}

/** The fibres run from tendon to tendon; drawn tight, the belly is banded across. */
function fibres(pen: Pen, belly: Belly, tight: number, { thread }: PieceLook): void {
  const count = Math.max(2, Math.round(belly.high / 5));
  pen.beginPath();
  for (let index = 0; index < count; index += 1) {
    const lane = ((index + 0.5) / count) * 1.6 - 0.8;
    for (let step = 0; step <= 12; step += 1) {
      const x = (step / 12 - 0.5) * belly.long * 1.82;
      if (step === 0) pen.moveTo(x, fibre(belly, lane, x));
      else pen.lineTo(x, fibre(belly, lane, x));
    }
  }
  pen.stroke(thread ? INK : PAPER, 1.1, [11, 4, 5, 4]);
  if (tight <= 0.05) return;
  pen.save();
  pen.fade(tight);
  const bands = Math.max(3, Math.round(belly.long / 7));
  pen.beginPath();
  for (let band = 1; band < bands; band += 1) {
    const x = (band / bands - 0.5) * belly.long * 1.6;
    pen.moveTo(x, fibre(belly, -0.86, x));
    pen.quadraticCurveTo(x + 4, 0, x, fibre(belly, 0.86, x));
  }
  pen.stroke(INK, 1.1);
  pen.restore();
}

/** A tendon from the end of the box to the belly. */
function tendon(pen: Pen, from: number, to: number, thick: number, thread: boolean): void {
  pen.beginPath();
  pen.moveTo(from, -thick * 0.62);
  pen.quadraticCurveTo(mix(from, to, 0.4), -thick * 0.22, to, -thick * 0.34);
  pen.lineTo(to, thick * 0.34);
  pen.quadraticCurveTo(mix(from, to, 0.4), thick * 0.22, from, thick * 0.62);
  pen.closePath();
  inked(pen, 2);
  pen.fill(thread ? YELLOW : CREAM);
}

function muscle(pen: Pen, long: number, thick: number, look: PieceLook): void {
  const { time, seed, thread } = look;
  const tight = look.is('tight');
  const quiver = Math.sin(time * 9 + seed) * 0.012 * tight;
  const belly: Belly = {
    long: long * mix(0.37, 0.25, tight),
    high: (thick / 2 - 5) * mix(0.56, 1, tight) * (1 + quiver),
  };
  const sinew = Math.min(thick * 0.24, 13);
  if (thread) pen.glow(0, 0, long * 0.4, YELLOW_RGB, 0.35);
  tendon(pen, -long / 2 + 3, -belly.long * 0.86, sinew, thread);
  tendon(pen, long / 2 - 3, belly.long * 0.86, sinew, thread);
  const spots = spindle(belly);
  curve(pen, spots);
  inked(pen, 2.6);
  pen.fill(thread ? YELLOW : RUST);
  fibres(pen, belly, tight, look);
}

/** A muscle along the longer side of its box. Tight, it is short and thick between long tendons. */
export const drawMuscle: DrawPiece = (pen, look) => along(pen, look, (long, thick) => muscle(pen, long, thick, look));
