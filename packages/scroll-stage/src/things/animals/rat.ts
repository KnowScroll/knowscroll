import { blob, cuts, dot, line, type Spot } from '../../pen/marks.js';
import { TAU } from '../../pen/numbers.js';
import type { Pen } from '../../pen/pen.js';
import type { DrawThing, Look } from '../look.js';
import { between, drawLeg, FAR, footAt, phaseOf, type Stride } from './rig.js';
import { taper } from './tail.js';

/** Hunched over its haunches, or stretched out as it scurries. */
const HUNCHED: readonly Spot[] = [
  [-9.4, -4.4],
  [-8, -9.6],
  [-3, -13],
  [3, -12],
  [7, -9],
  [8, -4.4],
  [3, -2.6],
  [-4, -1.6],
];
const STRETCHED: readonly Spot[] = [
  [-10.4, -5.4],
  [-8, -9],
  [-2.6, -10.6],
  [3.4, -10],
  [8, -8.4],
  [8.6, -4.2],
  [3, -3],
  [-4.6, -2.6],
];

/** A sharp snout, round bare ears, a bead of an eye and whiskers. */
function head(pen: Pen, { tones, time, seed }: Look): void {
  const { ink, cut, mid, paper } = tones;
  blob(
    pen,
    [
      [-3.6, -3],
      [0.6, -3.4],
      [5, -0.6],
      [8, 1.8],
      [7.2, 2.8],
      [2, 3.4],
      [-3, 2.8],
    ],
    ink,
  );
  for (const [x, y, size] of [
    [-2.4, -4.2, 2],
    [-0.2, -3.7, 2.4],
  ] as const) {
    dot(pen, x, y, size, ink);
    dot(pen, x + 0.2, y + 0.1, size * 0.55, mid);
  }
  dot(pen, 2.2, -0.6, 0.85, paper);
  dot(pen, 2.4, -0.6, 0.45, ink);
  dot(pen, 8, 1.9, 0.8, mid);
  const twitch = Math.sin(time * 9 + seed) * 0.5;
  for (const [x, y] of [
    [10, -1.6],
    [9.4, 4.6],
    [6, 5.6],
  ] as const) {
    line(
      pen,
      [
        [5.6, 1.6],
        [x, y + twitch],
      ],
      ink,
      0.3,
    );
    line(
      pen,
      [
        [5.2, 1.8],
        [2, 1.8 + (y - 1.8) * 0.3],
      ],
      cut,
      0.24,
    );
  }
}

function legs(pen: Pen, stride: Stride, colour: string, side: 0 | 1): void {
  for (const [hip, rest, bend, offset] of [
    [[5, -5.4], [6, 0], 1, side * 0.14 + 0.5],
    [[-5.4, -5.6], [-5, 0], -1, side * 0.14],
  ] as const) {
    drawLeg(pen, {
      hip: [hip[0] + side * 1.4, hip[1]],
      foot: footAt([rest[0] + side * 1.8, 0], stride, offset),
      upper: 3.4,
      lower: 2.8,
      bend,
      widths: [2.8, 1.3, 1.1],
      end: 'paw',
      colour,
    });
  }
}

/** A rat: sitting up to sniff, or running with its tail out behind. */
export const rat: DrawThing = (pen, look) => {
  const running = look.is('running');
  const { ink, cut } = look.tones;
  const stride: Stride = {
    phase: phaseOf(look.travelled, look.moving, 8, 0.45, 0.2),
    go: running,
    length: 8,
    lift: 2.6,
    duty: 0.45,
  };
  const hop = -Math.abs(Math.sin(stride.phase * TAU)) * 1.2 * running;
  const wave = Math.sin(stride.phase * TAU + 1) * running;
  pen.save();
  pen.translate(0, hop);
  legs(pen, stride, FAR, 1);
  const tip: Spot = [-17.4, -1.2 - running * (5 + wave * 2) - hop * running];
  taper(pen, { from: [-8, -4], bend: [-12, 0.6 - running * 9], to: tip, start: 2.4, end: 0.6 }, ink);
  blob(pen, between(HUNCHED, STRETCHED, running), ink);
  legs(pen, stride, ink, 0);
  cuts(pen, cut, [
    [-8, -7.6, 6, 0.45, -0.7],
    [-5, -5, 5, 0.4, 1],
    [1, -10.4, 4.6, 0.35, 0.3],
  ]);
  pen.save();
  pen.translate(8.4, -7.6 + running * 0.8);
  pen.rotate((1 - running) * (0.1 + Math.sin(look.time * 2.3 + look.seed) * 0.08));
  head(pen, look);
  pen.restore();
  pen.restore();
};
