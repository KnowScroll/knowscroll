import { blob, cuts, dot, line, shape, type Spot } from '../../pen/marks.js';
import type { Pen } from '../../pen/pen.js';
import type { DrawThing, Look } from '../look.js';
import { bob, drawLeg, FAR, footAt, phaseOf, type Stride } from './rig.js';
import { taper } from './tail.js';

/** A square body: a level back to the high hip bones, a deep belly, a dewlap under the neck. */
const BODY: readonly Spot[] = [
  [-30, -38],
  [-25, -42],
  [-18, -39.6],
  [-4, -38.6],
  [9, -41.6],
  [19, -44],
  [25, -41],
  [22, -30],
  [18, -20],
  [10, -18],
  [-2, -16],
  [-14, -18.6],
  [-22, -21],
  [-30, -28],
];

/** The black and white of her hide. */
const PATCHES: readonly (readonly Spot[])[] = [
  [
    [-14, -38.6],
    [-5, -37.6],
    [-2, -31],
    [-8, -25],
    [-13, -28],
    [-19, -31],
  ],
  [
    [5, -40],
    [13, -41],
    [13, -33],
    [17, -28],
    [11, -23],
    [3, -27],
    [6, -33],
  ],
  [
    [-29, -34],
    [-24, -35],
    [-22, -29],
    [-27, -27],
  ],
  [
    [-4, -20],
    [3, -21],
    [5, -17.4],
    [-3, -16.8],
  ],
];

/** A long face, a broad pale muzzle, horns that curve up and ears out sideways. */
function head(pen: Pen, { tones }: Look): void {
  const { ink, cut, mid, paper } = tones;
  blob(
    pen,
    [
      [-5, -5],
      [1, -6.6],
      [6, -4],
      [10, 4],
      [13.4, 8],
      [12, 11.6],
      [7.4, 12],
      [3.6, 8],
      [-1, 6],
      [-5.6, 2],
    ],
    ink,
  );
  // The blaze down her face, and the muzzle.
  blob(
    pen,
    [
      [2.2, -5],
      [4.8, -3.4],
      [8.8, 4.4],
      [6.4, 5],
      [3, -1],
    ],
    paper,
  );
  blob(
    pen,
    [
      [7.4, 6],
      [11, 5.6],
      [13.8, 8.4],
      [12.4, 11.8],
      [8, 12],
      [6.2, 9],
    ],
    mid,
  );
  dot(pen, 11.6, 8.6, 0.9, ink);
  line(
    pen,
    [
      [8.4, 10.6],
      [12, 10.4],
    ],
    ink,
    0.6,
  );
  dot(pen, 1.8, -0.8, 1.2, paper);
  dot(pen, 2.1, -0.6, 0.6, ink);
  blob(
    pen,
    [
      [-3.6, -3],
      [-10, -4.6],
      [-12.4, -1.6],
      [-6, -0.2],
    ],
    ink,
  );
  cuts(pen, cut, [[-11, -2.4, 4.6, 0.6, 0.2]]);
  for (const [from, bend, to] of [
    [
      [-1, -6],
      [-4, -11],
      [1, -13.6],
    ],
    [
      [2.4, -6],
      [5, -9.4],
      [9.6, -9.6],
    ],
  ] as const) {
    taper(pen, { from, bend, to, start: 3.6, end: 0.6 }, ink);
    taper(pen, { from, bend, to, start: 2.2, end: 0.2 }, paper);
  }
}

function legs(pen: Pen, stride: Stride, colour: string, side: 0 | 1): void {
  const shift = side * 4.4;
  drawLeg(pen, {
    hip: [13 + shift * 0.7, -24],
    foot: footAt([14 + shift, 0], stride, 0.25 + side * 0.5),
    upper: 13,
    lower: 11.6,
    bend: 1,
    widths: [7.6, 3.8, 3.2],
    end: 'hoof',
    colour,
  });
  drawLeg(pen, {
    hip: [-22 + shift, -28],
    foot: footAt([-24 + shift, 0], stride, side * 0.5),
    upper: 15,
    lower: 14.6,
    bend: -1,
    widths: [9.4, 3.9, 3.2],
    end: 'hoof',
    colour,
  });
}

function udder(pen: Pen, { tones }: Look): void {
  const { ink, mid } = tones;
  for (const x of [-14.6, -11, -7.8]) {
    shape(
      pen,
      [
        [x - 1.1, -16],
        [x + 1.1, -16],
        [x + 0.7, -11.6],
        [x - 0.5, -11.6],
      ],
      mid,
      0,
    );
    line(
      pen,
      [
        [x - 1.1, -14],
        [x - 0.5, -11.6],
        [x + 0.7, -11.6],
        [x + 1.1, -14],
      ],
      ink,
      0.5,
    );
  }
  blob(
    pen,
    [
      [-18.4, -20],
      [-4, -18],
      [-5.4, -13.8],
      [-11, -12.8],
      [-16.4, -14.6],
    ],
    mid,
  );
  pen.stroke(ink, 0.8);
}

/** A cow, standing to chew or walking home. */
export const cow: DrawThing = (pen, look) => {
  const walking = look.is('walking');
  const { ink, cut, paper } = look.tones;
  const stride: Stride = {
    phase: phaseOf(look.travelled, look.moving, 15, 0.66, 0.1),
    go: walking,
    length: 15,
    lift: 4.4,
    duty: 0.66,
  };
  const swish = Math.sin(look.time * 1.7 + look.seed);
  pen.save();
  pen.translate(0, bob(stride, 1.2));
  legs(pen, stride, FAR, 1);
  udder(pen, look);
  taper(pen, { from: [-28, -40], bend: [-37, -38], to: [-33.6 + swish * 2.6, -13], start: 3.4, end: 1.2 }, ink);
  blob(
    pen,
    [
      [-35 + swish * 2.6, -15],
      [-31.6 + swish * 2.6, -15],
      [-31 + swish * 3, -7],
      [-34.6 + swish * 3, -6],
    ],
    ink,
  );
  // The near legs go on before the body, so that their tops do not cut into the patches of her hide.
  legs(pen, stride, ink, 0);
  blob(pen, BODY, ink);
  for (const patch of PATCHES) blob(pen, patch, paper);
  cuts(pen, cut, [
    [-27, -40, 7, 0.55, 0.62],
    [15, -36, 8, 0.6, 1.9],
    [-21, -27, 6, 0.5, 0.9],
  ]);
  // Neck and head, nodding as she steps.
  shape(
    pen,
    [
      [15, -43],
      [28, -45.4],
      [30, -34],
      [20, -24],
    ],
    ink,
    0,
  );
  pen.save();
  pen.translate(26, -40.4 + Math.sin(stride.phase * Math.PI * 4) * 1.2 * walking);
  pen.rotate(Math.sin(look.time * 0.9 + look.seed) * 0.04);
  head(pen, look);
  pen.restore();
  pen.restore();
};
