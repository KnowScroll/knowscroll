import { blob, box, cuts, line, shape, type Spot } from '../../pen/marks.js';
import { ramp } from '../../pen/numbers.js';
import type { Pen } from '../../pen/pen.js';
import { CREAM, INK, PAPER, WARM } from '../../pen/tones.js';
import { sweeps } from '../carve.js';
import { cord, faded, lettered, piece, stuffOf, threadGlow, turned, type Stuff } from '../kit.js';
import type { DrawThing } from '../look.js';
import { glassBody, glints, within } from './glass.js';

const BOTTLE: readonly Spot[] = [
  [-4, -66],
  [4, -66],
  [4.2, -52],
  [8, -45],
  [12.4, -39],
  [13, -28],
  [12.8, -5],
  [10.6, -0.6],
  [0, -0.2],
  [-10.6, -0.6],
  [-12.8, -5],
  [-13, -28],
  [-12.4, -39],
  [-8, -45],
  [-4.2, -52],
];

function drawLabel(pen: Pen, sign: string): void {
  blob(
    pen,
    [
      [-13, -29],
      [0, -30],
      [13, -29],
      [13, -13],
      [0, -12],
      [-13, -13],
    ],
    CREAM,
  );
  line(
    pen,
    [
      [-12, -26.4],
      [12, -26.4],
    ],
    INK,
    0.7,
  );
  line(
    pen,
    [
      [-12, -15.6],
      [12, -15.6],
    ],
    INK,
    0.7,
  );
  if (sign === '')
    cuts(pen, INK, [
      [-7, -21, 14, 1.2],
      [-4.6, -18.4, 9, 0.6],
    ]);
  else lettered(pen, sign, { x: 0, y: -18.4, width: 21, most: 8 }, INK);
}

/** The wine inside, or nothing, seen through the glass; the cork only while there is something to keep in. */
function drawWhole(pen: Pen, full: number, stuff: Stuff, sign: string): void {
  glassBody(pen, BOTTLE);
  within(pen, BOTTLE, () => {
    const level = -46 * full;
    if (full <= 0.01) return;
    box(pen, -16, level, 32, -level + 4, stuff.thread ? stuff.body : INK, 0.15);
    line(
      pen,
      [
        [-14, level + 1.6],
        [14, level + 1.4],
      ],
      stuff.thread ? INK : WARM[1],
      1,
    );
  });
  cord(
    pen,
    [
      [-4, -66],
      [-4.2, -52],
      [-8, -45],
      [-12.4, -39],
      [-13, -28],
      [-12.8, -5],
      [-10.6, -0.6],
      [10.6, -0.6],
      [12.8, -5],
      [13, -28],
      [12.4, -39],
      [8, -45],
      [4.2, -52],
      [4, -66],
    ],
    INK,
    1.8,
  );
  glints(pen, -8.6, -37, -8);
  drawLabel(pen, sign);
  piece(
    pen,
    [
      [-5.4, -68.4],
      [5.4, -68.4],
      [5, -63],
      [-5, -63],
    ],
    stuff,
    0.2,
  );
  faded(pen, full, () => {
    shape(
      pen,
      [
        [-3.4, -68],
        [-3, -73.4],
        [3, -73.4],
        [3.4, -68],
      ],
      CREAM,
      0.3,
    );
    line(
      pen,
      [
        [-3.4, -68],
        [-3, -73.4],
        [3, -73.4],
        [3.4, -68],
      ],
      INK,
      0.8,
    );
  });
}

/** In pieces: the foot still stands in its wine, and the neck lies across it with its cork. */
function drawSmashed(pen: Pen, stuff: Stuff): void {
  const glass = stuff.thread ? stuff.body : WARM[0];
  const spilt = stuff.thread ? stuff.mid : INK;
  blob(
    pen,
    [
      [-17, -2],
      [-12, -6],
      [2, -5],
      [16, -4],
      [13, -0.6],
      [-10, 0],
    ],
    spilt,
  );
  cord(
    pen,
    [
      [-13, -3.4],
      [-7, -4.2],
    ],
    PAPER,
    0.8,
  );
  const stump: readonly Spot[] = [
    [-11, -3],
    [-12, -22],
    [-7, -15],
    [-4, -29],
    [1, -17],
    [5, -33],
    [8, -18],
    [12, -24],
    [11.4, -3],
  ];
  shape(pen, stump, glass, 0.2);
  line(pen, [...stump, stump[0]!], INK, 1.6);
  shape(
    pen,
    [
      [-10.4, -4],
      [-10.6, -10],
      [-2, -12.6],
      [5, -9],
      [10.6, -11],
      [10.4, -4],
    ],
    spilt,
    0.4,
  );
  line(
    pen,
    [
      [-8, -7],
      [-8.4, -16],
    ],
    PAPER,
    1.5,
  );
  turned(pen, -2, -41, 1.25, () => {
    const neck: readonly Spot[] = [
      [-3.4, -13],
      [3.4, -13],
      [3.6, -2],
      [8, 6],
      [5, 5],
      [3, 12],
      [-1, 6],
      [-7, 11],
      [-4, -1],
    ];
    shape(pen, neck, glass, 0.2);
    line(pen, [...neck, neck[0]!], INK, 1.6);
    piece(
      pen,
      [
        [-5, -16],
        [5, -16],
        [4.4, -11],
        [-4.4, -11],
      ],
      stuff,
      0.2,
    );
    line(
      pen,
      [
        [-1.2, -9],
        [-1.4, 1],
      ],
      PAPER,
      1.2,
    );
  });
  for (const [x, y, angle] of [
    [-14, -15, 2.2],
    [13, -36, 0.7],
    [-11, -52, -0.9],
    [14, -12, -0.4],
  ] as const)
    turned(pen, x, y, angle, () => {
      shape(
        pen,
        [
          [-3, 1.6],
          [0, -3.4],
          [2.8, 2],
        ],
        glass,
        0.2,
      );
      line(
        pen,
        [
          [-3, 1.6],
          [0, -3.4],
          [2.8, 2],
          [-3, 1.6],
        ],
        INK,
        0.9,
      );
    });
}

/** A wine bottle: corked and full, clear and empty, or smashed. */
export const bottle: DrawThing = (pen, look) => {
  const stuff = stuffOf(look);
  const broken = ramp(0, 1, look.is('broken'));
  const full = look.is('full') + broken * 0.6;
  threadGlow(pen, stuff, 0, -34, 50);
  faded(pen, 1 - ramp(0.4, 0.6, broken), () =>
    turned(pen, 0, 0, Math.sin(broken * 30) * broken * 0.12, () => drawWhole(pen, Math.min(1, full), stuff, look.sign)),
  );
  faded(pen, ramp(0.4, 0.6, broken), () => drawSmashed(pen, stuff));
  if (broken > 0.45 && broken < 0.99)
    sweeps(pen, INK, [
      [[-14, -40], [-21, -46], [-26, -47], 1.6],
      [[14, -38], [22, -43], [27, -43], 1.6],
    ]);
};
