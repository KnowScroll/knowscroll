import { blob, cuts, dot, line, type Spot } from '../../pen/marks.js';
import { chance } from '../../pen/numbers.js';
import type { Pen } from '../../pen/pen.js';
import type { DrawThing, Look } from '../look.js';
import { bob, drawLeg, FAR, footAt, phaseOf, type Stride } from './rig.js';

/** High humped shoulders, a great rump, hardly any tail. */
const BODY: readonly Spot[] = [
  [-36, -30],
  [-35, -40],
  [-27, -46],
  [-14, -45],
  [-4, -46],
  [8, -53],
  [18, -50],
  [27, -42],
  [28, -30],
  [20, -20],
  [8, -17],
  [-8, -20],
  [-20, -17],
  [-32, -20],
];

/** A broad skull, small round ears and a long pale muzzle, carried low. */
function head(pen: Pen, { tones }: Look): void {
  const { ink, cut, mid, paper } = tones;
  dot(pen, -1, -8.6, 3.8, ink);
  blob(
    pen,
    [
      [-8, -6],
      [0, -8],
      [6, -5],
      [9, -1],
      [16, 1.6],
      [16.6, 5.4],
      [13, 8],
      [5, 9],
      [-4, 8],
      [-9, 2],
    ],
    ink,
  );
  dot(pen, -4.6, -7.4, 4, ink);
  pen.beginPath();
  pen.arc(-4.4, -7.4, 2, 2.6, 5.8);
  pen.stroke(cut, 0.8);
  blob(
    pen,
    [
      [9.4, 0.8],
      [15.6, 2.2],
      [15.6, 5.4],
      [12.4, 6.8],
      [7.6, 5.4],
    ],
    mid,
  );
  dot(pen, 15.4, 2.6, 1.9, ink);
  line(
    pen,
    [
      [8, 6.2],
      [13.4, 6],
    ],
    ink,
    0.8,
  );
  dot(pen, 4.4, -2.4, 1.2, paper);
  dot(pen, 4.8, -2.3, 0.65, ink);
  cuts(pen, cut, [
    [3, -5, 4, 0.5, 0.45],
    [-5, 3, 7, 0.55, 0.6],
  ]);
}

function legs(pen: Pen, stride: Stride, colour: string, side: 0 | 1): void {
  const shift = side * 6;
  // A bear walks on the flat of its feet, both legs of one side nearly together.
  drawLeg(pen, {
    hip: [15 + shift * 0.6, -30],
    foot: footAt([15 + shift, 0], stride, side * 0.5 + 0.14),
    upper: 16,
    lower: 14.6,
    bend: 1,
    widths: [13.6, 9, 7.6],
    end: 'paw',
    colour,
  });
  drawLeg(pen, {
    hip: [-23 + shift, -30],
    foot: footAt([-23 + shift, 0], stride, side * 0.5),
    upper: 16,
    lower: 15.4,
    bend: -1,
    widths: [17, 9.4, 7.6],
    end: 'paw',
    colour,
  });
}

/** Rough fur, cut in short strokes that lie the way the hair does. */
function fur(pen: Pen, { tones }: Look): void {
  const strokes = Array.from({ length: 34 }, (_, index) => {
    const x = -32 + chance(index) * 54;
    const y = -44 + chance(index + 50) * 22 - (x > 2 && x < 20 ? 4 : 0);
    return [x, y, 3.4 + chance(index + 9) * 3, 0.4, 2.5 - (x + 32) * 0.012] as const;
  });
  cuts(pen, tones.cut, strokes);
  cuts(pen, tones.cut, [
    [2, -47, 16, 0.7, 2.5],
    [-22, -40, 15, 0.65, 2.1],
  ]);
}

/** A bear: standing with its head low, or walking with the roll of its shoulders. */
export const bear: DrawThing = (pen, look) => {
  const walking = look.is('walking');
  const stride: Stride = {
    phase: phaseOf(look.travelled, look.moving, 17, 0.68, 0.1),
    go: walking,
    length: 17,
    lift: 5,
    duty: 0.68,
  };
  pen.save();
  pen.translate(0, bob(stride, 1.6));
  legs(pen, stride, FAR, 1);
  dot(pen, -36, -35, 3.4, look.tones.ink);
  blob(pen, BODY, look.tones.ink);
  legs(pen, stride, look.tones.ink, 0);
  fur(pen, look);
  pen.save();
  pen.translate(27, -34 + Math.sin(look.time * 1.2 + look.seed) * 0.8);
  pen.rotate(0.1 + Math.sin(look.time * 0.8 + look.seed) * 0.05 * (1 - walking));
  head(pen, look);
  pen.restore();
  pen.restore();
};
