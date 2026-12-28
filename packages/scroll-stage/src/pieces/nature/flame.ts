import { dot, gouge } from '../../pen/marks.js';
import { TAU } from '../../pen/numbers.js';
import type { Pen } from '../../pen/pen.js';
import { CREAM, EMBER_RGB, INK, PAPER, RUST, YELLOW, YELLOW_LIGHT, YELLOW_RGB } from '../../pen/tones.js';
import { edged } from '../rim.js';
import type { DrawPiece, PieceLook } from '../look.js';
import { inked } from './edge.js';

/** The three tongues of a flame: where each stands across, how tall and how broad it is. */
const TONGUES = [
  [-0.22, 0.62, 0.56],
  [0.23, 0.54, 0.52],
  [0, 1, 0.82],
] as const;

/** One tongue: a round foot, a belly, and a tip that licks to one side. */
function tongue(pen: Pen, x: number, foot: number, wide: number, high: number, lick: number): void {
  pen.moveTo(x, foot);
  pen.bezierCurveTo(x - wide * 0.62, foot, x - wide * 0.55, foot - high * 0.3, x - wide * 0.2, foot - high * 0.52);
  pen.quadraticCurveTo(x + lick * 0.2, foot - high * 0.72, x + lick, foot - high);
  pen.bezierCurveTo(
    x + lick * 0.2 + wide * 0.1,
    foot - high * 0.66,
    x + wide * 0.78,
    foot - high * 0.34,
    x + wide * 0.36,
    foot - high * 0.08,
  );
  pen.quadraticCurveTo(x + wide * 0.2, foot, x, foot);
  pen.closePath();
}

/** All three tongues of one layer, the further in the smaller. */
function layer(pen: Pen, foot: number, high: number, inset: number, { width, time, seed }: PieceLook): void {
  const beat = (index: number): number => Math.sin(time * (5 + index * 1.2) + seed * 2 + index * 2.1);
  pen.beginPath();
  TONGUES.forEach(([across, tall, broad], index) => {
    const reach = high * tall * inset * (0.93 + 0.07 * beat(index));
    const lick = beat(index + 3) * width * 0.11 * inset;
    tongue(pen, across * width * inset, foot, width * broad * inset, reach, lick);
  });
}

function fire(pen: Pen, foot: number, high: number, look: PieceLook): void {
  layer(pen, foot, high, 1, look);
  inked(pen, 3.6);
  pen.fill(look.thread ? YELLOW : RUST);
  layer(pen, foot - 1.6, high, 0.72, look);
  pen.fill(look.thread ? YELLOW_LIGHT : CREAM);
  layer(pen, foot - 2.4, high, 0.44, look);
  pen.stroke(INK, 1.1);
  pen.fill(PAPER);
  pen.beginPath();
  gouge(pen, -look.width * 0.3, foot - 3, high * 0.34, 1.2, -1.78);
  gouge(pen, look.width * 0.31, foot - 4, high * 0.3, 1.2, -1.32);
  gouge(pen, 0, foot - 3, high * 0.2, 1.4, -1.57);
  pen.fill(INK);
}

/** The thread of smoke that stands over a flame that is out. */
function wisp(pen: Pen, foot: number, high: number, { width, time }: PieceLook): void {
  pen.beginPath();
  for (let step = 0; step <= 16; step += 1) {
    const share = step / 16;
    const x = Math.sin(share * 7 - time * 1.6) * width * 0.11 * share;
    const y = foot - share * high * 0.8;
    if (step === 0) pen.moveTo(x, y);
    else pen.lineTo(x, y);
  }
  inked(pen, 2);
}

/** A flame on its bed. Out, the bed stands dark with one ember and a thread of smoke. */
export const drawFlame: DrawPiece = (pen, look) => {
  const { width, height, thread, seed } = look;
  const out = look.is('out');
  const bed = Math.max(5, Math.min(height * 0.1, 11));
  const foot = height / 2 - bed + 1;
  const high = (height - bed) * (1 - out);
  if (high > 2) {
    pen.glow(0, foot - high * 0.4, width * 0.72, thread ? YELLOW_RGB : EMBER_RGB, 0.55 * (1 - out));
    fire(pen, foot, high, look);
  }
  if (out > 0.3) {
    pen.save();
    pen.fade((out - 0.3) / 0.7);
    wisp(pen, foot, height - bed, look);
    pen.restore();
  }
  const half = width * 0.36;
  edged(
    pen,
    [
      [-half, foot],
      [half, foot],
      [half * 0.74, height / 2],
      [-half * 0.74, height / 2],
    ],
    thread,
    seed,
  );
  if (out > 0.5) {
    dot(pen, half * 0.2, foot + bed * 0.36, Math.max(1.4, bed * 0.22), thread ? INK : RUST);
    pen.beginPath();
    pen.arc(-half * 0.3, foot + bed * 0.4, 1.2, 0, TAU);
    pen.fill(PAPER);
  }
};
