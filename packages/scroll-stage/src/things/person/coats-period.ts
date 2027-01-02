/** Above the waist: the coats and gowns that say a time at a glance. */
import { blob, box, cuts, dot, line, shape } from '../../pen/marks.js';
import type { Pen } from '../../pen/pen.js';
import type { Tones } from '../../pen/tones.js';

export const PERIOD_COATS = {
  // A collarless coat hanging open over a long waistcoat, a row of buttons, and white linen at the throat.
  skirted: (pen, { cut, paper }) => {
    blob(
      pen,
      [
        [1.2, -12.6],
        [4.2, -11.2],
        [5, -8.6],
        [3.4, -9],
        [2, -10],
      ],
      paper,
    );
    line(
      pen,
      [
        [2.6, -9],
        [2.8, -3],
        [1.6, 1],
      ],
      paper,
      0.7,
    );
    for (const y of [-8, -6, -4, -2]) dot(pen, 1.2, y, 0.45, paper);
    cuts(pen, cut, [
      [-3.2, -9.6, 7.6, 0.4, 1.62],
      [-3, -1.2, 5, 0.35, -0.06],
    ]);
  },
  // A kerchief round the shoulders and a bodice laced up the front, drawn in to a small waist.
  bodice: (pen, { ink, cut, paper }) => {
    shape(
      pen,
      [
        [-3.4, -11.8],
        [-0.6, -12.8],
        [2.6, -12],
        [4.2, -8.6],
        [2.2, -6.8],
        [-1, -9.6],
      ],
      paper,
      0,
    );
    line(
      pen,
      [
        [-2.8, -10.8],
        [1.8, -7.8],
      ],
      ink,
      0.35,
    );
    for (const y of [-6.4, -4.6, -2.8])
      line(
        pen,
        [
          [1, y],
          [3, y + 1.4],
        ],
        paper,
        0.45,
      );
    line(
      pen,
      [
        [-2.4, -0.2],
        [2.6, -0.4],
      ],
      cut,
      0.8,
    );
    cuts(pen, cut, [[-2.2, -8, 6.4, 0.35, 1.45]]);
  },
  // The short cape of a hood over the shoulders, its edge cut in points, a belt with a pouch.
  hooded: (pen, { ink, cut, mid }) => {
    blob(
      pen,
      [
        [-5.6, -8.2],
        [-4.6, -12.6],
        [-1, -14],
        [3, -12.6],
        [5.4, -8.6],
        [2, -6.6],
        [-2, -6.4],
      ],
      ink,
    );
    line(
      pen,
      [
        [-5, -8.4],
        [-3.4, -7],
        [-2, -8],
        [-0.4, -6.8],
        [1.2, -8],
        [2.8, -7],
        [4.8, -8.8],
      ],
      cut,
      0.6,
    );
    line(
      pen,
      [
        [-3.4, -1.2],
        [3.6, -1.6],
      ],
      mid,
      1.3,
    );
    blob(
      pen,
      [
        [1, -1],
        [3.6, -1.2],
        [4.4, 2.2],
        [2.4, 3.6],
        [0.6, 2],
      ],
      ink,
    );
    cuts(pen, cut, [[1.2, 0.2, 2.8, 0.4, 0.15]]);
  },
  // A plain gown: a round neck, a girdle low on the hips with its end hanging.
  kirtle: (pen, { cut, mid }) => {
    line(
      pen,
      [
        [-1.4, -12.4],
        [1, -10.8],
        [2.8, -11.6],
      ],
      cut,
      0.55,
    );
    line(
      pen,
      [
        [-2.6, -2],
        [0, -0.8],
        [2.8, -0.4],
      ],
      mid,
      1.1,
    );
    cuts(pen, cut, [[-2, -9, 5.4, 0.35, 1.5]]);
  },
  // A dark coat of one colour, buttoned to a low turned collar, a belt with its plate, a cartridge pouch behind.
  fieldcoat: (pen, { ink, cut, mid, paper }) => {
    line(
      pen,
      [
        [-1.6, -12.4],
        [1.2, -11.2],
        [3.2, -12],
      ],
      mid,
      0.8,
    );
    for (const y of [-9.2, -6.8, -4.4]) dot(pen, 3.1, y, 0.45, cut);
    line(
      pen,
      [
        [-3.5, -1.2],
        [3.5, -1.6],
      ],
      mid,
      1.4,
    );
    box(pen, 2, -2.4, 1.7, 1.8, paper, 0);
    box(pen, -6, -2, 3.2, 3.6, ink, 0.15);
    cuts(pen, mid, [
      [-5.8, -0.6, 2.8, 0.4],
      [-2.8, -9.4, 5.6, 0.35, 1.58],
    ]);
  },
  // A wide pale collar over the shoulders and a sash that draws the waist in.
  crinoline: (pen, { ink, cut, paper }) => {
    shape(
      pen,
      [
        [-3.6, -10.8],
        [-1, -12.8],
        [1.6, -12.4],
        [3.6, -10.4],
        [2.8, -8.2],
        [0.4, -9.4],
        [-2, -8.6],
      ],
      paper,
      0,
    );
    dot(pen, 2.2, -9.4, 0.5, ink);
    line(
      pen,
      [
        [-2, -0.2],
        [2.2, -0.6],
      ],
      paper,
      0.9,
    );
    cuts(pen, cut, [[-1.8, -7, 5.4, 0.3, 1.35]]);
  },
  // Plain field dress: a turned collar, a flap on the breast pocket, buttons.
  battledress: (pen, { cut, mid }) => {
    line(
      pen,
      [
        [-1.4, -12.6],
        [1.6, -10.6],
        [3.2, -12],
      ],
      mid,
      0.9,
    );
    line(
      pen,
      [
        [0.6, -8],
        [3.6, -8.2],
      ],
      cut,
      0.5,
    );
    for (const y of [-6.2, -4.4]) dot(pen, 3.6, y, 0.4, cut);
    cuts(pen, mid, [[-2.8, -6, 4.6, 0.4, 1.45]]);
  },
} satisfies Readonly<Record<string, (pen: Pen, tones: Tones) => void>>;
