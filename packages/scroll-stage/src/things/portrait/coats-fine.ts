import { blob, dot } from '../../pen/marks.js';
import { sweeps } from '../carve.js';
import { linen, type DrawCollar } from './cloth.js';

/** Collars of dresses, habits and robes. */
export const FINE_COLLARS = {
  dress: (pen, tones) => {
    sweeps(pen, tones.paper, [[[-12, -22], [0, -8], [11, -17], 1.2]]);
    sweeps(pen, tones.cut, [
      [[-22, -16], [-19, -6], [-20, 3], 0.9],
      [[16, -12], [17, -5], [16, 3], 0.8],
    ]);
    dot(pen, 1, -8.6, 2, tones.paper);
    dot(pen, 1, -8.6, 0.8, tones.ink);
  },
  'girl-dress': (pen, tones) => {
    linen(
      pen,
      [
        [-13, -23],
        [-3, -18],
        [5, -15.6],
        [12, -17],
        [9, -9],
        [2, -12],
        [-6, -9],
        [-13, -14],
      ],
      tones,
    );
    sweeps(pen, tones.cut, [[[-20, -14], [-18, -5], [-20, 3], 0.9]]);
  },
  bustle: (pen, tones) => {
    for (const [x, y] of [
      [-10, -27],
      [-6.4, -24],
      [-2.4, -22],
      [2, -20.6],
      [6, -20.6],
    ] as const)
      dot(pen, x, y, 2.6, tones.ink);
    sweeps(pen, tones.paper, [[[-10, -25], [-2, -19], [8, -18.4], 0.9]]);
    for (const y of [-12, -6, 0]) dot(pen, 8 + y * 0.1, y, 1.1, tones.cut);
    sweeps(pen, tones.cut, [
      [[-22, -17], [-14, -8], [-14, 3], 1.1],
      [[18, -10], [14, -4], [13, 3], 0.9],
    ]);
  },
  gown: (pen, tones) => {
    sweeps(pen, tones.paper, [[[-12, -22], [-1, -5], [10, -17], 1.6]]);
    for (const x of [-9, -5, -1, 3, 7]) dot(pen, x, -12 + Math.abs(x + 1) * -0.7, 1.2, tones.paper);
    sweeps(pen, tones.cut, [
      [[-23, -16], [-19, -6], [-21, 3], 1],
      [[17, -11], [18, -4], [17, 3], 0.9],
    ]);
  },
  habit: (pen, tones) => {
    blob(
      pen,
      [
        [-29, -20],
        [-24, -35],
        [-13, -34],
        [-6, -22],
        [-14, -12],
        [-24, -12],
      ],
      tones.ink,
    );
    sweeps(pen, tones.cut, [
      [[-26, -21], [-20, -32], [-10, -28], 1.3],
      [[-15, -28], [-8, -14], [8, -12], 1.4],
      [[13, -18], [8, -8], [2, 3], 1],
      [[-30, -9], [-28, -3], [-29, 3], 0.8],
    ]);
  },
  robe: (pen, tones) => {
    // A cloth thrown over the far shoulder and across the chest, held by a round clasp.
    sweeps(pen, tones.paper, [
      [[-12, -22], [-1, -12], [10, -17], 1.3],
      [[14, -18], [2, -4], [-20, 3], 2.6],
    ]);
    sweeps(pen, tones.cut, [
      [[20, -13], [9, -2], [-6, 3], 1.1],
      [[-25, -15], [-22, -6], [-25, 3], 1],
    ]);
    dot(pen, 14.6, -16, 2.6, tones.paper);
    dot(pen, 14.6, -16, 1, tones.ink);
  },
  royal: (pen, tones) => {
    blob(
      pen,
      [
        [-35, -9],
        [-25, -23],
        [-13, -28],
        [0, -18],
        [14, -19],
        [27, -9],
        [22, -1],
        [4, -4],
        [-14, -9],
        [-28, -1],
      ],
      tones.paper,
    );
    pen.stroke(tones.ink, 0.9);
    for (const [x, y] of [
      [-27, -11],
      [-20, -19],
      [-18, -11],
      [-10, -20],
      [-8, -12],
      [2, -10],
      [11, -13],
      [19, -9],
    ] as const)
      sweeps(pen, tones.ink, [[[x, y], [x - 0.3, y + 2.4], [x + 0.4, y + 4.6], 1.3]]);
    sweeps(pen, tones.cut, [[[-6, -2], [4, 1], [16, -1], 1]]);
  },
} satisfies Readonly<Record<string, DrawCollar>>;
