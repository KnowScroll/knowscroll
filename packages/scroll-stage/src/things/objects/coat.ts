import { dot, line, shape, type Spot } from '../../pen/marks.js';
import type { Pen } from '../../pen/pen.js';
import { INK, PAPER } from '../../pen/tones.js';
import { sweeps } from '../carve.js';
import { cord, piece, round, stuffOf, threadGlow, turned, type Stuff } from '../kit.js';
import type { DrawThing } from '../look.js';

/** The peg on its little board. */
function drawHook(pen: Pen): void {
  shape(
    pen,
    [
      [-13, -86],
      [13, -86],
      [13, -79],
      [-13, -79],
    ],
    INK,
    0.3,
  );
  dot(pen, -9, -82.5, 1, PAPER);
  dot(pen, 9, -82.5, 1, PAPER);
  cord(
    pen,
    [
      [0, -82],
      [1, -77],
      [-3, -75],
    ],
    INK,
    2.6,
  );
}

/** A long greatcoat hung by its loop: collar, lapels, two rows of buttons, sleeves hanging empty. */
function greatcoat(pen: Pen, stuff: Stuff): void {
  const { cut } = stuff;
  cord(
    pen,
    [
      [-3, -71],
      [0, -77.6],
      [3, -71],
    ],
    INK,
    1.4,
  );
  // Sleeves behind the body.
  for (const side of [-1, 1]) {
    round(
      pen,
      [
        [side * 9, -66],
        [side * 17, -60],
        [side * 21, -44],
        [side * 22.6, -24],
        [side * 16, -23],
        [side * 13, -40],
        [side * 9, -52],
      ],
      stuff,
    );
    cord(
      pen,
      [
        [side * 15.6, -28.4],
        [side * 19, -27.4],
        [side * 22.4, -28.8],
      ],
      cut,
      0.8,
    );
  }
  piece(
    pen,
    [
      [-7, -71],
      [0, -67],
      [7, -71],
      [15, -64],
      [13.6, -48],
      [12, -38],
      [16, -18],
      [19.6, -3],
      [8, -0.6],
      [1, -3],
      [-6, -0.4],
      [-19, -3.6],
      [-15, -20],
      [-12, -38],
      [-13.6, -48],
      [-15, -64],
    ],
    stuff,
    0.3,
  );
  // Collar and lapels.
  for (const side of [-1, 1]) {
    piece(
      pen,
      [
        [side * 2, -68],
        [side * 8, -72.6],
        [side * 12.6, -66],
        [side * 8, -62],
        [side * 11, -58],
        [side * 1.6, -47],
      ],
      stuff,
      0.15,
    );
    line(
      pen,
      [
        [side * 2.6, -66],
        [side * 8, -71],
        [side * 11.4, -66],
        [side * 7, -62],
        [side * 9.6, -58],
        [side * 1.8, -48],
      ],
      cut,
      0.8,
    );
  }
  line(
    pen,
    [
      [0.6, -47],
      [1.4, -4],
    ],
    cut,
    0.7,
  );
  for (const y of [-44, -35, -26])
    for (const x of [-4.4, 5.4]) {
      dot(pen, x, y, 1.6, cut);
      dot(pen, x, y, 0.5, INK);
    }
  line(
    pen,
    [
      [-10, -22],
      [-4, -21],
    ],
    cut,
    1,
  );
  line(
    pen,
    [
      [6, -21],
      [12, -22.6],
    ],
    cut,
    1,
  );
  cord(
    pen,
    [
      [-12, -38.6],
      [0, -37.4],
      [12, -38.6],
    ],
    cut,
    0.7,
  );
  sweeps(pen, cut, [
    [[-11, -34], [-11.6, -20], [-15, -7], 0.9],
    [[-6.4, -20], [-7.4, -12], [-8, -5], 0.6],
    [[10, -16], [12, -10], [13.4, -5], 0.7],
    [[-19, -52], [-20.4, -42], [-20.6, -34], 0.8],
  ]);
}

/** A fisherman's oilskin with its sou'wester on the peg: it shines, and it fastens with toggles. */
function oilskin(pen: Pen, stuff: Stuff): void {
  const shine = stuff.thread ? PAPER : stuff.cut;
  for (const side of [-1, 1]) {
    round(
      pen,
      [
        [side * 8, -60],
        [side * 17, -54],
        [side * 22, -38],
        [side * 23, -20],
        [side * 15, -19],
        [side * 12, -34],
        [side * 8, -46],
      ],
      stuff,
    );
    sweeps(pen, shine, [[[side * 14.6, -52], [side * 19, -40], [side * 19.6, -26], 1.3]]);
  }
  round(
    pen,
    [
      [-9, -64],
      [0, -61],
      [9, -64],
      [15, -56],
      [15.6, -36],
      [19, -8],
      [16, -2],
      [0, -4],
      [-16, -2],
      [-19, -8],
      [-15.6, -36],
      [-15, -56],
    ],
    stuff,
  );
  line(
    pen,
    [
      [0.6, -60],
      [1, -5],
    ],
    shine,
    0.8,
  );
  for (const y of [-50, -39, -28]) {
    line(
      pen,
      [
        [-5, y],
        [-1, y],
      ],
      shine,
      0.8,
    );
    turned(pen, 2.6, y, 0.1, () =>
      piece(
        pen,
        [
          [-2.6, -1.3],
          [3, -1.3],
          [3, 1.3],
          [-2.6, 1.3],
        ],
        { ...stuff, body: shine, thread: false },
        0.1,
      ),
    );
  }
  for (const x of [-9.6, 9.6])
    cord(
      pen,
      [
        [x - 4, -17],
        [x, -15.6],
        [x + 4, -17],
      ],
      shine,
      0.9,
    );
  sweeps(pen, shine, [
    [[-11.6, -52], [-12, -36], [-14.6, -10], 2.4],
    [[-7, -34], [-7.6, -22], [-8, -10], 0.7],
    [[11.6, -40], [13, -24], [15, -12], 1.1],
  ]);
  // The sou'wester, hung over the peg: a round crown and a brim long at the back.
  const rim: readonly Spot[] = [
    [-15, -68],
    [-9, -72],
    [9, -72],
    [13, -69],
    [10, -65],
    [-2, -66],
    [-17, -60],
  ];
  round(
    pen,
    [
      [-9, -70],
      [-7, -78],
      [0, -80.6],
      [7, -78],
      [9, -70],
    ],
    stuff,
  );
  round(pen, rim, stuff);
  cord(
    pen,
    [
      [-14, -66],
      [-2, -69],
      [11, -68.6],
    ],
    shine,
    0.8,
  );
  sweeps(pen, shine, [[[-6, -73], [-4.6, -77.4], [0, -78.6], 1.1]]);
}

/** A coat on a hook, or an oilskin with its hat. */
export const coat: DrawThing = (pen, look) => {
  const stuff = stuffOf(look);
  threadGlow(pen, stuff, 0, -40, 56);
  drawHook(pen);
  // It stirs a very little on its peg.
  turned(pen, 0, -76, Math.sin(look.time * 0.9) * 0.012, () => {
    pen.translate(0, 76);
    if (look.look === 'oilskin') oilskin(pen, stuff);
    else greatcoat(pen, stuff);
  });
};
