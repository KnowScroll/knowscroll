import { blob, cuts, dot, line, shape, type Spot } from '../../pen/marks.js';
import { mix, TAU } from '../../pen/numbers.js';
import type { Pen } from '../../pen/pen.js';
import type { DrawThing, Look } from '../look.js';
import { between, bob, drawLeg, FAR, footAt, phaseOf, towards, type Stride } from './rig.js';
import { taper } from './tail.js';
import { segment } from '../segment.js';

const STANDING: readonly Spot[] = [
  [-10.6, -16],
  [-7, -18],
  [-1, -15.6],
  [5, -17],
  [8.4, -19],
  [12, -14.6],
  [10.6, -10],
  [6, -8.4],
  [-2, -9.6],
  [-8.6, -7.6],
  [-12.6, -11.4],
];
/** Curled into a loaf, nose to tail. */
const CURLED: readonly Spot[] = [
  [-12.4, -7],
  [-10, -13.4],
  [-3, -16.6],
  [4.6, -15.4],
  [9, -12],
  [11.6, -7],
  [11, -2.6],
  [6, 0],
  [-2, 0.2],
  [-9, -0.2],
  [-12.8, -2.8],
];

function face(pen: Pen, asleep: number, look: Look): void {
  const { tones } = look;
  const { ink, cut, paper } = tones;
  if (asleep < 0.6) {
    blob(
      pen,
      [
        [0.6, -1.2],
        [2.6, -2.4],
        [4.4, -1.2],
        [2.6, -0.2],
      ],
      paper,
    );
    segment(pen, [2.7, -2], [2.7, -0.5], ink, 0.6);
  } else
    line(
      pen,
      [
        [0.8, -1.4],
        [2.4, -0.7],
        [4.2, -1.3],
      ],
      cut,
      0.45,
    );
  dot(pen, 6.3, 0.9, 0.55, paper);
  cuts(pen, cut, [
    [6, 2.4, 3, 0.28, Math.PI - 0.3],
    [-4.4, 2.6, 3.6, 0.3, 0.45],
  ]);
  for (const [x, y] of [
    [11.6, -0.6],
    [12, 2],
    [10.8, 4.4],
  ] as const) {
    segment(pen, [5, 1.8], [x, y], ink, 0.35);
    segment(pen, [4.6, 2], [0.6, 2.2 + (y - 2) * 0.35], cut, 0.26);
  }
}

/** Round skull, two pointed ears, a small muzzle and long whiskers. */
function head(pen: Pen, asleep: number, look: Look): void {
  const { tones } = look;
  const { ink, cut } = tones;
  for (const [left, tip] of [
    [-4.8, [-4.4, -9.4]],
    [0.4, [3.6, -9.6]],
  ] as const) {
    shape(pen, [[left, -2.8], tip, [left + 4.4, -4]], ink, 0);
    shape(
      pen,
      [
        [left + 1.2, -3.8],
        [mix(tip[0], left + 2, 0.24), mix(tip[1], -4, 0.24)],
        [left + 3, -4.4],
      ],
      cut,
      0,
    );
  }
  blob(
    pen,
    [
      [-5.4, -0.6],
      [-3.6, -4.4],
      [1.2, -5],
      [4.6, -2.8],
      [6.6, 0.6],
      [5.4, 2],
      [6, 3],
      [2.6, 4.6],
      [-2.4, 4.6],
      [-5.6, 2.4],
    ],
    ink,
  );
  face(pen, asleep, look);
}

function legs(pen: Pen, stride: Stride, asleep: number, colour: string, side: 0 | 1): void {
  const shift = side * 2.2;
  drawLeg(pen, {
    hip: towards([7 + shift * 0.5, -11], [6, -4], asleep),
    foot: towards(footAt([7.6 + shift, 0], stride, 0.25 + side * 0.5), [8, 0], asleep),
    upper: 6,
    lower: 5.2,
    bend: 1,
    widths: [3.8, 2.2, 1.9],
    end: 'paw',
    colour,
  });
  drawLeg(pen, {
    hip: towards([-8 + shift, -11.4], [-7, -4], asleep),
    foot: towards(footAt([-8.8 + shift * 1.4, 0], stride, side * 0.5), [-4, 0], asleep),
    upper: 6.6,
    lower: 6,
    bend: -1,
    widths: [5.4, 2.4, 1.9],
    end: 'paw',
    colour,
  });
}

/** Up like a mast with a hook at the top when it walks; wrapped round its feet when it sleeps. */
function tailOf(pen: Pen, walking: number, asleep: number, look: Look): void {
  const flick = Math.sin(look.time * 2.2 + look.seed) * 2 * (1 - asleep);
  const root = towards([-11.4, -14.6], [-11.4, -5], asleep);
  const bend = towards(towards([-20, -13], [-13, -30], walking), [-17, 3.4], asleep);
  const tip = towards(towards([-15.6 + flick, -25], [-7 + flick * 0.6, -26.6], walking), [6, -1.6], asleep);
  taper(pen, { from: root, bend, to: tip, start: 3.2, end: 2.2 }, look.tones.ink);
  if (asleep > 0.5) {
    pen.beginPath();
    pen.moveTo(-12, -4);
    pen.quadraticCurveTo(-11, 0, 5, -3.2);
    pen.stroke(look.tones.cut, 0.45);
  }
}

/** A cat: standing, walking with its tail up, or asleep in a ball. */
export const cat: DrawThing = (pen, look) => {
  const walking = look.is('walking');
  const asleep = look.is('asleep');
  const { ink, cut } = look.tones;
  const stride: Stride = {
    phase: phaseOf(look.travelled, look.moving, 9, 0.64, 0.1),
    go: walking,
    length: 9,
    lift: 3,
    duty: 0.64,
  };
  const breath = Math.sin(look.time * 1.7 + look.seed) * 0.55 * asleep;
  pen.save();
  pen.translate(0, bob(stride, 0.8));
  if (asleep < 0.5) {
    legs(pen, stride, asleep, FAR, 1);
    tailOf(pen, walking, asleep, look);
  }
  blob(
    pen,
    between(STANDING, CURLED, asleep).map(([x, y], index): Spot => [x, y - (index > 0 && index < 4 ? breath : 0)]),
    ink,
  );
  legs(pen, stride, asleep, ink, 0);
  cuts(pen, cut, [
    [-10.6, mix(-14, -10, asleep), 7, 0.45, 0.85],
    [-11.2, mix(-11, -6.6, asleep), 5.4, 0.4, 0.6],
    [6, mix(-15, -12, asleep), 5.4, 0.4, 1.8],
    [-4, mix(-14.4, -15, asleep), 6, 0.35, 0.2],
    [1, mix(-14.6, -14.4, asleep), 5, 0.35, 0.3],
  ]);
  if (asleep > 0.5) tailOf(pen, walking, asleep, look);
  pen.save();
  pen.translate(mix(9.6, 7.4, asleep), mix(-18.4, -7.4, asleep));
  pen.rotate(asleep * 0.34 + Math.sin(look.time * 0.8 + look.seed) * 0.04 * (1 - asleep) * Math.cos(TAU * walking));
  head(pen, asleep, look);
  pen.restore();
  pen.restore();
};
