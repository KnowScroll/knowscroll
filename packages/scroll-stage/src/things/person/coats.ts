import { blob, box, cuts, dot, line, shape } from '../../pen/marks.js';
import type { Pen } from '../../pen/pen.js';
import type { Tones } from '../../pen/tones.js';
import type { Coat } from './wardrobe.js';

/** What tells one coat from another above the waist. */
export const COAT_DETAILS: Readonly<Record<Coat, (pen: Pen, tones: Tones) => void>> = {
  jacket: (pen, { cut }) => {
    cuts(pen, cut, [
      [1.2, -11.8, 6.6, 0.55, 1.25],
      [-3, -9.4, 5.6, 0.45, 1.62],
      [0.4, -2.4, 2.6, 0.3, 0.05],
      [-2.8, 0.2, 5.8, 0.35],
    ]);
    dot(pen, 3, -4.4, 0.45, cut);
    dot(pen, 3, -2.2, 0.45, cut);
  },
  tails: (pen, { cut, paper }) => {
    shape(
      pen,
      [
        [1.2, -12.4],
        [3.5, -10.6],
        [3.9, -7.2],
        [2.6, -5.4],
      ],
      paper,
      0,
    );
    cuts(pen, cut, [
      [0.2, -12, 7.4, 0.5, 1.25],
      [-3.2, -9.8, 7, 0.45, 1.66],
      [-3, -1, 6, 0.3, -0.08],
    ]);
    dot(pen, 2.7, -3.6, 0.4, cut);
  },
  shirt: (pen, { cut, mid }) => {
    cuts(pen, cut, [
      [-0.4, -12.6, 3.6, 0.45, 0.75],
      [2.6, -9, 8, 0.3, 1.66],
      [-3, -0.4, 6.4, 0.5],
    ]);
    cuts(pen, mid, [[-2.8, -8, 4, 0.5, 1.4]]);
  },
  military: (pen, { cut, paper }) => {
    line(
      pen,
      [
        [-2.4, -11.6],
        [3.4, -1],
      ],
      paper,
      1.1,
    );
    line(
      pen,
      [
        [2.6, -11],
        [-3, -1.6],
      ],
      paper,
      1.1,
    );
    box(pen, -3.4, -0.6, 6.8, 1.1, paper, 0);
    cuts(pen, cut, [[-3.6, -9, 5, 0.3, 1.58]]);
    for (const y of [-9, -6.8]) dot(pen, 3.4, y, 0.45, cut);
  },
  sailor: (pen, { ink, paper, cut }) => {
    shape(
      pen,
      [
        [-5, -11.4],
        [-1.2, -13],
        [-0.8, -8],
        [-4.8, -7],
      ],
      paper,
      0,
    );
    line(
      pen,
      [
        [-4.2, -10.6],
        [-4, -8],
        [-1.6, -8.8],
      ],
      ink,
      0.55,
    );
    line(
      pen,
      [
        [-0.8, -10],
        [2.8, -8],
        [2.4, -12],
      ],
      paper,
      0.9,
    );
    cuts(pen, cut, [[-3, -0.4, 6, 0.4]]);
  },
  hoodie: (pen, { ink, cut, paper }) => {
    blob(
      pen,
      [
        [-6, -11.4],
        [-4, -14.4],
        [-0.6, -12.8],
        [-2.4, -9],
        [-4.8, -8.2],
      ],
      ink,
    );
    cuts(pen, cut, [
      [-5.2, -11, 4.4, 0.4, -0.6],
      [-0.6, -5.2, 4.6, 0.3, 0.2],
      [-0.6, -5.2, 4.2, 0.3, 1.9],
      [-3.2, 0, 6.4, 0.5],
    ]);
    line(
      pen,
      [
        [1.6, -11.4],
        [2.8, -7.4],
      ],
      paper,
      0.5,
    );
    dot(pen, 2.8, -7, 0.55, paper);
  },
  smock: (pen, { cut }) => {
    cuts(pen, cut, [
      [-2.4, -10.6, 3.4, 0.3, 1.7],
      [-0.2, -10.8, 3.6, 0.3, 1.6],
      [2, -10.4, 3.2, 0.3, 1.45],
      [-3.2, -11.2, 6.4, 0.35, 0.02],
      [-3.4, -1.4, 6.8, 0.6, 0.04],
    ]);
  },
  armour: (pen, { cut }) => {
    cuts(
      pen,
      cut,
      [-9.4, -7, -4.6, -2.2].map((y) => [-3.8, y, 7.8, 0.5, 0.05] as const),
    );
    dot(pen, 2.4, -11, 0.8, cut);
  },
  greatcoat: (pen, { cut }) => {
    cuts(pen, cut, [
      [0.2, -12.4, 7, 0.65, 1.15],
      [-3.6, -9.6, 7.4, 0.45, 1.62],
      [-3.4, -2.8, 6.8, 0.55, 0.06],
    ]);
    for (const [x, y] of [
      [3, -6],
      [3, -4.4],
      [1.2, -5.6],
    ] as const)
      dot(pen, x, y, 0.45, cut);
  },
  labcoat: (pen, { ink, mid }) => {
    line(
      pen,
      [
        [0.6, -12.4],
        [3.2, -6.4],
        [3, 0.6],
      ],
      ink,
      0.6,
    );
    for (const y of [-5, -2.4]) dot(pen, 1.7, y, 0.45, ink);
    cuts(pen, mid, [
      [-3, -9.4, 7, 0.35, 1.55],
      [-1.6, -4, 2.4, 0.3],
    ]);
  },
  cape: (pen, { cut, paper }) => {
    dot(pen, 1.6, -11.4, 0.9, paper);
    cuts(pen, cut, [
      [-3, -10, 7.6, 0.4, 1.3],
      [-3.4, -0.8, 6.8, 0.55, 0.04],
    ]);
  },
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
};
