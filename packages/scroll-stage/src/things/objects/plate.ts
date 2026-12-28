import { blob, cuts, dot, line, type Spot } from '../../pen/marks.js';
import { ramp } from '../../pen/numbers.js';
import type { Pen } from '../../pen/pen.js';
import { INK, PAPER, WARM } from '../../pen/tones.js';
import { sweeps } from '../carve.js';
import { cord, faded } from '../kit.js';
import type { DrawThing } from '../look.js';

/** A china plate seen at a slant: the foot it stands on, the rim with its painted line, the well. */
function china(pen: Pen): void {
  blob(
    pen,
    [
      [-24, -3],
      [24, -3],
      [18, 0],
      [-18, 0],
    ],
    INK,
  );
  pen.beginPath();
  pen.ellipse(0, -7, 43, 6.6, 0, 0, Math.PI * 2);
  pen.fill(PAPER);
  pen.stroke(INK, 1.5);
  pen.beginPath();
  pen.ellipse(0, -7, 37, 5, 0, 0, Math.PI * 2);
  pen.stroke(INK, 0.6);
  pen.beginPath();
  pen.ellipse(0, -6.6, 29, 3.6, 0, 0, Math.PI * 2);
  pen.stroke(WARM[1], 0.9);
}

/** Supper on it: a heap of mash, a sausage or two, peas, and the steam off them. */
function food(pen: Pen, time: number): void {
  const mash: readonly Spot[] = [
    [-25, -7],
    [-22, -15],
    [-15, -17],
    [-10, -21],
    [-3, -16],
    [1, -8],
  ];
  blob(pen, mash, PAPER);
  cord(pen, mash, INK, 1.2);
  cord(
    pen,
    [
      [-19, -12],
      [-13, -15.4],
      [-8, -13],
    ],
    WARM[1],
    1,
  );
  // Two sausages, browned, lying curved against the mash.
  for (const [x, y] of [
    [2, -12],
    [6, -6.4],
  ] as const) {
    const sausage: readonly Spot[] = [
      [x, y],
      [x + 8, y - 2.8],
      [x + 17, y - 1],
    ];
    cord(pen, sausage, INK, 7.4);
    cord(pen, sausage, WARM[2], 4.6);
    cord(
      pen,
      [
        [x + 2, y - 1.8],
        [x + 8, y - 4],
        [x + 13, y - 3.2],
      ],
      PAPER,
      0.9,
    );
  }
  for (const [x, y] of [
    [-3, -6],
    [1, -5],
    [-1, -9],
    [28, -9],
    [31, -6.6],
    [25, -5],
    [-28, -6],
  ] as const) {
    dot(pen, x, y, 2.3, INK);
    dot(pen, x - 0.7, y - 0.7, 0.6, PAPER);
  }
  for (const [x, start] of [
    [-11, 0],
    [13, 2],
  ] as const) {
    const steam: Spot[] = Array.from({ length: 4 }, (_, step) => [
      x + Math.sin(step * 1.4 - time * 1.8 + start) * 2.4,
      -20 - step * 2,
    ]);
    cord(pen, steam, WARM[2], 1.2);
  }
}

/** Crumbs, a smear and the knife and fork laid together: somebody has finished. */
function leftovers(pen: Pen): void {
  for (const [x, y] of [
    [-18, -8],
    [-13, -6],
    [-20, -5.6],
    [-6, -9],
    [-10, -4.6],
  ] as const)
    dot(pen, x, y, 0.9, INK);
  cord(
    pen,
    [
      [-24, -6],
      [-17, -9.4],
      [-9, -7],
    ],
    WARM[1],
    1.8,
  );
  line(
    pen,
    [
      [-4, -12],
      [30, -5],
    ],
    INK,
    2.2,
  );
  line(
    pen,
    [
      [-1, -15],
      [33, -8],
    ],
    INK,
    2.2,
  );
  for (const offset of [-1.8, 0, 1.8])
    line(
      pen,
      [
        [-11, -14 + offset],
        [-4, -12 + offset * 0.3],
      ],
      INK,
      0.9,
    );
  blob(
    pen,
    [
      [-13, -18],
      [-6, -17.4],
      [-1, -15],
      [-10, -15],
    ],
    INK,
  );
  sweeps(pen, PAPER, [[[2, -10.4], [9, -9], [17, -7.6], 0.5]]);
}

/** A plate with supper on it, or cleared. */
export const plate: DrawThing = (pen, look) => {
  const full = ramp(0, 1, look.is('full'));
  china(pen);
  faded(pen, full, () => food(pen, look.time));
  faded(pen, 1 - full, () => leftovers(pen));
  cuts(pen, PAPER, [[-14, -1.6, 28, 0.4]]);
};
