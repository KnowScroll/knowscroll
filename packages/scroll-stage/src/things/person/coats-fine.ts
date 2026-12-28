import { blob, cuts, dot, line, shape } from '../../pen/marks.js';
import type { Pen } from '../../pen/pen.js';
import type { Tones } from '../../pen/tones.js';

/** Gowns, habits and robes, above the waist. */
export const FINE_COATS = {
  dress: (pen, { cut }) => {
    cuts(pen, cut, [
      [-2.8, -4.2, 5.4, 0.5, 0.06],
      [-1.2, -12, 3.8, 0.4, 0.6],
      [-2.6, -9.6, 4, 0.3, 1.45],
    ]);
  },
  'girl-dress': (pen, { cut, paper }) => {
    shape(
      pen,
      [
        [-1.2, -12.8],
        [2.6, -11.8],
        [0.8, -9.6],
      ],
      paper,
      0,
    );
    cuts(pen, cut, [[-2.6, -4.2, 5, 0.5, 0.06]]);
  },
  bustle: (pen, { cut }) => {
    cuts(pen, cut, [
      [-2.4, -4, 4.8, 0.55, 0.1],
      [2.8, -8, 5.6, 0.3, 1.95],
      [-2.8, -9.8, 6.4, 0.3, 1.3],
    ]);
    for (const y of [-9.4, -7.4, -5.4]) dot(pen, 2.2, y, 0.35, cut);
  },
  gown: (pen, { ink, paper, cut }) => {
    // A standing ruff behind the neck.
    shape(
      pen,
      [
        [-1, -12],
        [-4.6, -16.6],
        [-3.4, -17],
        [-2.6, -15.6],
        [-1.6, -16.2],
        [-0.6, -13.4],
      ],
      paper,
      0,
    );
    line(
      pen,
      [
        [-1.2, -12.6],
        [-3.6, -16],
      ],
      ink,
      0.4,
    );
    line(
      pen,
      [
        [-2.4, -5.4],
        [1.6, -3],
        [2.4, -5.6],
      ],
      paper,
      0.6,
    );
    cuts(pen, cut, [[-2.6, -10, 5, 0.3, 1.25]]);
    dot(pen, 2.6, -10.6, 0.6, paper);
  },
  habit: (pen, { ink, cut, paper }) => {
    blob(
      pen,
      [
        [-6.2, -10],
        [-4.6, -14.2],
        [-0.8, -13],
        [-1.8, -8.6],
        [-4.6, -6.8],
      ],
      ink,
    );
    cuts(pen, cut, [
      [-5.4, -10.4, 4.6, 0.45, -0.55],
      [2.4, -10.6, 8.4, 0.35, 1.72],
    ]);
    line(
      pen,
      [
        [-3.4, -2.6],
        [3.6, -3],
      ],
      paper,
      0.9,
    );
    line(
      pen,
      [
        [2.2, -2.8],
        [2.8, 3],
        [2.4, 6.4],
      ],
      paper,
      0.8,
    );
    dot(pen, 2.4, 6.8, 0.75, paper);
  },
  robe: (pen, { cut, paper }) => {
    // A band at the neck, against which the beard stands, the fold of a cloth thrown over one shoulder, and a cord.
    line(
      pen,
      [
        [-1.4, -12.8],
        [1.4, -9.8],
        [4.4, -9],
      ],
      paper,
      0.9,
    );
    line(
      pen,
      [
        [2.8, -12],
        [0.4, -7.4],
        [-3.8, -3.6],
      ],
      paper,
      0.8,
    );
    line(
      pen,
      [
        [-3.3, -2],
        [3.4, -2.6],
      ],
      cut,
      0.8,
    );
    cuts(pen, cut, [
      [-2.6, -10.6, 5.6, 0.35, 1],
      [1.6, -2.4, 4.4, 0.35, 1.3],
    ]);
  },
  royal: (pen, { ink, paper, cut }) => {
    blob(
      pen,
      [
        [-5.2, -9.6],
        [-2.6, -13.2],
        [1.8, -12.8],
        [4.6, -9],
        [1.4, -7.4],
        [-2.4, -8],
      ],
      paper,
    );
    for (const [x, y] of [
      [-3, -9.8],
      [-0.4, -9],
      [2.2, -9.2],
      [-1.6, -11.2],
      [1, -11],
    ] as const)
      cuts(pen, ink, [[x, y, 1.5, 0.45, 1.6]]);
    cuts(pen, cut, [
      [2.6, -6.4, 6.4, 0.5, 1.62],
      [-3.2, -0.6, 6.6, 0.6, 0.02],
    ]);
  },
} satisfies Readonly<Record<string, (pen: Pen, tones: Tones) => void>>;
