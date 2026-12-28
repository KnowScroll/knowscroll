import { blob, curve, cuts, dot, type Spot } from '../../pen/marks.js';
import { mix, TAU } from '../../pen/numbers.js';
import type { Pen } from '../../pen/pen.js';
import type { DrawThing, Look } from '../look.js';
import { between, bob, drawLeg, FAR, footAt, phaseOf, towards, type Stride } from './rig.js';
import { taper } from './tail.js';
import { segment } from '../segment.js';

const STANDING: readonly Spot[] = [
  [-13, -19.6],
  [-8, -19.8],
  [-2, -18],
  [5, -20.4],
  [9.4, -25],
  [14.6, -20],
  [12.6, -13.6],
  [8, -9],
  [-3, -12.4],
  [-11, -11],
  [-15, -15.4],
];
/** Curled down to sleep, its chin on its paws. */
const LYING: readonly Spot[] = [
  [-14, -9.6],
  [-10, -13.8],
  [-3, -14.4],
  [5, -12.4],
  [10, -10.6],
  [14, -7],
  [13, -3],
  [8, -0.4],
  [-3, 0],
  [-12, 0],
  [-16, -4],
];

/** The head from the side, round its skull: a long muzzle, a black nose, a hanging ear. */
function head(pen: Pen, asleep: number, fly: number, { tones }: Look): void {
  const { ink, cut, paper } = tones;
  blob(
    pen,
    [
      [-4.4, -0.6],
      [-2.6, -4],
      [1.4, -4.4],
      [3.8, -2.4],
      [8.4, -1.6],
      [9.6, 0.4],
      [8, 1.9],
      [5, 1.8],
      [6.4, 3.2],
      [2, 3.8],
      [-1, 4.4],
      [-4.4, 2.6],
    ],
    ink,
  );
  // Curled up, the head lies against its own body, so an edge parts them.
  if (asleep > 0.5) pen.stroke(cut, 0.55);
  dot(pen, 9, -0.6, 1.25, ink);
  if (asleep < 0.6) {
    dot(pen, 2.2, -1.5, 0.75, paper);
    dot(pen, 2.45, -1.5, 0.35, ink);
  } else segment(pen, [1.2, -1.2], [3.4, -0.8], cut, 0.45);
  cuts(pen, cut, [
    [8.2, 0.9, 4.6, 0.32, Math.PI - 0.08],
    [3.4, -3.3, 3, 0.3, 0.55],
  ]);
  // The ear hangs, and flies back when it runs.
  pen.save();
  pen.translate(-1.2, -3.2);
  pen.rotate(fly * 1.15);
  const ear: readonly Spot[] = [
    [-1.4, -0.6],
    [1.6, 0.4],
    [1.8, 4],
    [0.2, 8],
    [-2.2, 8.4],
    [-3.4, 4],
  ];
  blob(pen, ear, ink);
  if (asleep > 0.5) pen.stroke(cut, 0.55);
  pen.beginPath();
  pen.moveTo(1.4, 0.8);
  pen.quadraticCurveTo(2.4, 4.6, 0.2, 7.8);
  pen.stroke(cut, 0.5);
  pen.restore();
}

function legs(pen: Pen, stride: Stride, asleep: number, running: number, colour: string, side: 0 | 1): void {
  // A walk puts the feet down one after another; a gallop throws the fore pair and then the hind pair.
  const [fore, hind] = running > 0.5 ? [0.5 + side * 0.12, side * 0.1] : [0.25 + side * 0.5, side * 0.5];
  const shift = side * 2.3;
  const foreFoot = footAt([8.6 + shift, 0], stride, fore);
  const hindFoot = footAt([-10.8 + shift * 1.5, 0], stride, hind);
  drawLeg(pen, {
    hip: towards([8.2 + shift * 0.6, -13], [7, -4.4], asleep),
    foot: towards(foreFoot, [17.4 - side * 2, 0], asleep),
    upper: 7,
    lower: 6.4,
    bend: 1,
    widths: [4.4, 2.6, 2.2],
    end: 'paw',
    colour,
  });
  drawLeg(pen, {
    hip: towards([-9.6 + shift, -14], [-9, -5], asleep),
    foot: towards(hindFoot, [-3 - side * 2, 0], asleep),
    upper: 8.4,
    lower: 7,
    bend: -1,
    widths: [5.6, 2.7, 2.2],
    end: 'paw',
    colour,
  });
}

function tailOf(pen: Pen, running: number, asleep: number, look: Look): void {
  const wag = Math.sin(look.time * 6 + look.seed) * 2.2 * (1 - running) * (1 - asleep);
  const root: Spot = towards([-13.4, -18.6], [-14, -7], asleep);
  const bend = towards(towards([-18, -20], [-20, -19], running), [-20, -1], asleep);
  const tip = towards(towards([-17.6 + wag, -28.4], [-24, -20 + wag * 0.3], running), [-2, -1.6], asleep);
  taper(pen, { from: root, bend, to: tip, start: 3.4, end: 1 }, look.tones.ink);
}

function curledUp(pen: Pen, look: Look): void {
  const running = look.is('running');
  const asleep = look.is('asleep');
  const { ink, cut } = look.tones;
  const stride: Stride = {
    phase: phaseOf(look.travelled, look.moving, 17, 0.42, 0.06),
    go: running,
    length: 17,
    lift: 5.4,
    duty: 0.42,
  };
  if (asleep > 0.5) {
    legs(pen, stride, asleep, running, ink, 0);
    // The foreleg stretched out under its chin, the hind paw and the tail drawn round.
    for (const spots of [
      [
        [3, -3.6],
        [9, -2.2],
        [17.6, -2.4],
      ],
      [
        [-9, -9.6],
        [-4, -6],
        [-6, -1.6],
        [0, -1.8],
      ],
      [
        [-15, -5],
        [-10, -0.8],
        [-2, -0.6],
      ],
    ] as const) {
      curve(pen, spots, false);
      pen.stroke(cut, 0.55);
    }
  }
}

/** A hound: standing, running flat out, or asleep with its chin on its paws. */
export const dog: DrawThing = (pen, look) => {
  const running = look.is('running');
  const asleep = look.is('asleep');
  const { ink, cut } = look.tones;
  const stride: Stride = {
    phase: phaseOf(look.travelled, look.moving, 17, 0.42, 0.06),
    go: running,
    length: 17,
    lift: 5.4,
    duty: 0.42,
  };
  const breath = Math.sin(look.time * 1.8 + look.seed) * 0.5 * asleep;
  pen.save();
  pen.translate(0, bob(stride, 2.6));
  pen.save();
  pen.translate(0, -15);
  pen.rotate(Math.sin(stride.phase * TAU + 0.6) * 0.09 * running);
  pen.translate(0, 15);
  if (asleep < 0.5) legs(pen, stride, asleep, running, FAR, 1);
  tailOf(pen, running, asleep, look);
  blob(
    pen,
    between(STANDING, LYING, asleep).map(([x, y], index): Spot => [x, y - (index < 5 ? breath : 0)]),
    ink,
  );
  legs(pen, stride, asleep, running, ink, 0);
  // Shoulder, ribs and the round of the haunch.
  cuts(pen, cut, [
    [6, mix(-18, -11, asleep), 7, 0.55, 1.75],
    [1, mix(-11.6, -4, asleep), 6, 0.45, -0.12],
    [-12.6, mix(-17, -10.6, asleep), 8, 0.55, 0.72],
    [-13.4, mix(-13.4, -6.4, asleep), 6.4, 0.5, 0.5],
    [11.6, mix(-18, -7, asleep), 5.4, 0.4, 1.9],
  ]);
  pen.save();
  pen.translate(mix(mix(12, 14.4, running), 12.6, asleep), mix(mix(-23.6, -22, running), -5.6, asleep));
  pen.rotate(mix(0, 0.26, asleep) + Math.sin(look.time * 1.3 + look.seed) * 0.05 * (1 - asleep));
  head(pen, asleep, running, look);
  pen.restore();
  curledUp(pen, look);
  pen.restore();
  pen.restore();
};
