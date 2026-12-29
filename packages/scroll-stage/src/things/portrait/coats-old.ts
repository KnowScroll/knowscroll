import { blob, dot, line, shape, type Spot } from '../../pen/marks.js';
import { sweeps } from '../carve.js';
import { SHOULDERS, type DrawCollar } from './cloth.js';

/** Collars of antiquity and the Middle Ages. */
export const OLD_COLLARS = {
  tunic: (pen, tones) => {
    sweeps(pen, tones.paper, [[[-13, -23], [-3, -13], [10, -18], 1.4]]);
    sweeps(pen, tones.cut, [
      [[-30, -15], [-26, -6], [-27, 3], 0.9],
      [[20, -13], [21, -6], [20, 3], 0.8],
    ]);
  },
  toga: (pen, { ink, paper, mid }) => {
    // The whole cloth is pale: over both shoulders, open at the throat, with its folds falling across the chest.
    const cloth: readonly Spot[] = [...SHOULDERS.slice(0, 4), [-9, -15], [3, -11], ...SHOULDERS.slice(5)];
    blob(pen, cloth, paper);
    line(pen, [...cloth, cloth[0]!], ink, 1.1);
    sweeps(pen, ink, [
      [[-15, -22], [-2, -8], [16, 3], 3],
      [[-30, -18], [-12, -4], [10, 3], 1.3],
      [[-37, -8], [-24, 0], [-10, 3], 1],
      [[-18, -21], [-2, -8], [22, -2], 1.2],
    ]);
    sweeps(pen, mid, [
      [[14, -16], [22, -8], [26, 2], 1.4],
      [[-28, -4], [-22, 0], [-18, 3], 0.9],
    ]);
  },
  surcoat: (pen, { ink, paper, cut, mid }) => {
    // A hood of mail round the throat, the pale surcoat with its cross, and a plate on the shoulder.
    const mailed: readonly Spot[] = [
      [-19, -27],
      [13, -24],
      [15, -14],
      [-22, -12],
    ];
    shape(pen, mailed, ink, 0.2);
    for (const y of [-24, -20.6, -17.2])
      line(
        pen,
        [
          [-19, y],
          [13, y + 1],
        ],
        mid,
        1.7,
        [0.7, 2.1],
      );
    const coat: readonly Spot[] = [
      [-28, -15],
      [15, -17],
      [28, -8],
      [30, 3],
      [-30, 3],
    ];
    shape(pen, coat, paper, 0.2);
    line(pen, [...coat, coat[0]!], ink, 1.1);
    shape(
      pen,
      [
        [-2, -13],
        [4, -13],
        [4, -8],
        [10, -8],
        [10, -3],
        [4, -3],
        [4, 3],
        [-2, 3],
        [-2, -3],
        [-8, -3],
        [-8, -8],
        [-2, -8],
      ],
      ink,
      0,
    );
    blob(
      pen,
      [
        [-41, 3],
        [-37, -12],
        [-28, -20],
        [-17, -17],
        [-17, -7],
        [-23, 3],
      ],
      ink,
    );
    sweeps(pen, cut, [
      [[-37, -7], [-30, -16], [-19, -13], 1.2],
      [[-37, 0], [-30, -8], [-19, -7], 0.9],
    ]);
    dot(pen, -28, -10, 1.4, paper);
  },
  gambeson: (pen, { cut }) => {
    for (const x of [-30, -20, -10, 0, 10, 20, 29])
      line(
        pen,
        [
          [x * 0.86, -16 + Math.abs(x) * 0.16],
          [x, 3],
        ],
        cut,
        0.7,
        [3, 1.6],
      );
  },
} satisfies Readonly<Record<string, DrawCollar>>;
