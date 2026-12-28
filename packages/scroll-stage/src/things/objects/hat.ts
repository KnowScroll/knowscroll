import { blob, cuts, dot, line, ring, shape, type Spot } from '../../pen/marks.js';
import type { Pen } from '../../pen/pen.js';
import { INK, PAPER, WARM } from '../../pen/tones.js';
import { sweeps } from '../carve.js';
import { cord, piece, round, stuffOf, threadGlow, type Stuff } from '../kit.js';
import type { DrawThing } from '../look.js';

/** A tall silk hat with a curled brim and a ribbon. */
function topHat(pen: Pen, stuff: Stuff): void {
  const { cut, thread } = stuff;
  round(
    pen,
    [
      [-27, -8],
      [-18, -4.6],
      [0, -3.4],
      [18, -4.6],
      [27, -8],
      [22, -1.6],
      [8, 0],
      [-8, 0],
      [-22, -1.6],
    ],
    stuff,
  );
  piece(
    pen,
    [
      [-15, -5],
      [-16.6, -22],
      [-18, -38],
      [-10, -39.6],
      [10, -39.6],
      [18, -38],
      [16.6, -22],
      [15, -5],
      [0, -3.6],
    ],
    stuff,
    0.2,
  );
  cord(
    pen,
    [
      [-17.6, -38],
      [-8, -36.4],
      [8, -36.4],
      [17.6, -38],
    ],
    cut,
    0.9,
  );
  shape(
    pen,
    [
      [-15.6, -13],
      [0, -11.6],
      [15.6, -13],
      [15.3, -7.6],
      [0, -6],
      [-15.3, -7.6],
    ],
    thread ? INK : WARM[2],
    0.1,
  );
  sweeps(pen, thread ? PAPER : cut, [
    [[-12.6, -34], [-11.6, -24], [-11.4, -15], 2.2],
    [[-8.6, -33], [-8, -27], [-8, -22], 0.6],
    [[12.6, -34], [11.8, -28], [11.6, -24], 0.7],
    [[-20, -4.4], [0, -1.4], [20, -4.4], 0.6],
  ]);
}

/** A working man's flat cap: soft crown pulled forward over a short peak. */
function flatCap(pen: Pen, stuff: Stuff): void {
  const { cut } = stuff;
  round(
    pen,
    [
      [-24, -3],
      [-25, -13],
      [-17, -22],
      [-2, -26],
      [14, -22],
      [23, -13],
      [21, -7],
      [4, -4],
    ],
    stuff,
  );
  round(
    pen,
    [
      [6, -8],
      [21, -9],
      [29, -4],
      [26, -1],
      [15, -1.6],
      [6, -4],
    ],
    stuff,
  );
  piece(
    pen,
    [
      [-24.4, -7.6],
      [7, -5.4],
      [7, -0.6],
      [-23, -1.6],
    ],
    stuff,
    0.3,
  );
  cord(
    pen,
    [
      [-23, -8],
      [-8, -6.4],
      [6, -6.6],
    ],
    cut,
    0.8,
  );
  // The seams of the panels meet at the button on top.
  dot(pen, -1, -25, 2, stuff.thread ? INK : stuff.body);
  cord(
    pen,
    [
      [-1, -24],
      [-10, -18],
      [-18, -9],
    ],
    cut,
    0.55,
  );
  cord(
    pen,
    [
      [-1, -24],
      [2, -16],
      [1, -8],
    ],
    cut,
    0.55,
  );
  cord(
    pen,
    [
      [-1, -24],
      [10, -20],
      [19, -11],
    ],
    cut,
    0.55,
  );
  sweeps(pen, cut, [
    [[-20, -16], [-13, -21.6], [-5, -23.6], 1.1],
    [[10, -5.4], [18, -6.4], [25, -3.6], 0.7],
  ]);
}

/** A soldier's steel helmet: a shallow dome, a wide rim and the strap hanging. */
function helmet(pen: Pen, stuff: Stuff): void {
  const { cut } = stuff;
  cord(
    pen,
    [
      [-15, -10],
      [-9, -2],
      [0, -0.6],
      [10, -2],
      [15, -10],
    ],
    INK,
    1.6,
  );
  dot(pen, 0, -1.4, 1.8, INK);
  round(
    pen,
    [
      [-19, -10],
      [-18, -22],
      [-10, -30],
      [0, -32.4],
      [10, -30],
      [18, -22],
      [19, -10],
      [0, -8],
    ],
    stuff,
  );
  round(
    pen,
    [
      [-28, -9],
      [-18, -13.6],
      [0, -14.6],
      [18, -13.6],
      [28, -9],
      [18, -7.4],
      [0, -9],
      [-18, -7.4],
    ],
    stuff,
  );
  dot(pen, 0, -32.6, 2, stuff.thread ? INK : stuff.body);
  for (const x of [-13, 13]) dot(pen, x, -17, 1.1, cut);
  sweeps(pen, cut, [
    [[-15, -17], [-12, -26], [-3, -29.6], 1.7],
    [[-23, -10], [0, -13.4], [23, -10], 0.7],
    [[14, -23], [16, -19], [16.4, -16], 0.6],
  ]);
}

/** A crown: a jewelled band, five points with a pearl on each, and the velvet inside. */
function crown(pen: Pen, stuff: Stuff): void {
  const { cut, thread } = stuff;
  blob(
    pen,
    [
      [-19, -14],
      [-12, -28],
      [0, -31],
      [12, -28],
      [19, -14],
    ],
    thread ? INK : WARM[2],
  );
  const points: readonly Spot[] = [
    [-22, -12],
    [-25, -30],
    [-15, -21],
    [-12.6, -35],
    [-5.6, -22],
    [0, -39],
    [5.6, -22],
    [12.6, -35],
    [15, -21],
    [25, -30],
    [22, -12],
  ];
  piece(pen, points, stuff, 0.15);
  for (const [x, y] of [points[1]!, points[3]!, points[5]!, points[7]!, points[9]!]) {
    dot(pen, x, y - 1.4, 2.9, INK);
    dot(pen, x, y - 1.4, 1.9, PAPER);
  }
  piece(
    pen,
    [
      [-22, -13],
      [0, -10.6],
      [22, -13],
      [21, -2.4],
      [0, 0],
      [-21, -2.4],
    ],
    stuff,
    0.15,
  );
  cord(
    pen,
    [
      [-20.6, -10.6],
      [0, -8.2],
      [20.6, -10.6],
    ],
    cut,
    0.7,
  );
  cord(
    pen,
    [
      [-20, -4],
      [0, -1.8],
      [20, -4],
    ],
    cut,
    0.7,
  );
  for (const [x, y, radius] of [
    [-13, -6, 2],
    [0, -5, 2.9],
    [13, -6, 2],
  ] as const) {
    dot(pen, x, y, radius + 0.9, INK);
    dot(pen, x, y, radius, thread ? PAPER : WARM[0]);
    dot(pen, x - radius * 0.3, y - radius * 0.3, radius * 0.3, PAPER);
  }
  for (const x of [-12.4, 0, 12.4]) cuts(pen, cut, [[x, -19, 6, 0.7, Math.PI / 2]]);
  for (const x of [-6.6, 6.6]) ring(pen, x, -6, 0.9, 0.7, cut);
  line(
    pen,
    [
      [-21.6, -13],
      [-21, -3],
    ],
    cut,
    0.5,
  );
}

const HATS: Record<string, (pen: Pen, stuff: Stuff) => void> = { top: topHat, cap: flatCap, helmet, crown };

/** A hat set down on a table: a silk topper, a flat cap, a steel helmet or a crown. */
export const hat: DrawThing = (pen, look) => {
  const stuff = stuffOf(look);
  threadGlow(pen, stuff, 0, -20, 40);
  (HATS[look.look] ?? topHat)(pen, stuff);
};
