import { cuts, dot, line, shape, type Spot } from '../../pen/marks.js';
import { chance } from '../../pen/numbers.js';
import type { Pen } from '../../pen/pen.js';
import { CREAM, INK, PAPER, WARM, YELLOW_LIGHT, YELLOW_RGB } from '../../pen/tones.js';
import { faded, lettered, piece, stuffOf, type Stuff } from '../kit.js';
import type { DrawThing, Look } from '../look.js';

/** What a lit screen shows: the words given to it, or lines being typed with their cursor. */
function contents(pen: Pen, look: Look, on: number, x: number, top: number, wide: number, high: number): void {
  const glass: readonly Spot[] = [
    [x, top],
    [x + wide, top],
    [x + wide, top + high],
    [x, top + high],
  ];
  shape(pen, glass, WARM[3], 0.1);
  line(
    pen,
    [
      [x + 3, top + high - 6],
      [x + 3, top + 4],
      [x + 12, top + 3],
    ],
    WARM[1],
    1.2,
  );
  faded(pen, on, () => {
    pen.glow(x + wide / 2, top + high / 2, wide, look.thread ? YELLOW_RGB : [235, 216, 172], 0.45);
    shape(pen, glass, look.thread ? YELLOW_LIGHT : PAPER, 0.1);
    if (look.sign !== '') {
      lettered(pen, look.sign, { x: x + wide / 2, y: top + high / 2 + 3.4, width: wide - 6, most: 10 }, INK);
      return;
    }
    const rows = Math.floor((high - 8) / 6);
    const typed = (look.time * 1.4) % rows;
    for (let row = 0; row < rows; row += 1) {
      const full = (wide - 12) * (0.45 + chance(row + 5) * 0.55);
      // Earlier lines stand whole; the one being typed grows.
      const share = row < Math.floor(typed) ? 1 : row === Math.floor(typed) ? typed % 1 : 0;
      line(
        pen,
        [
          [x + 6, top + 7 + row * 6],
          [x + 6 + full * share, top + 7 + row * 6],
        ],
        INK,
        1.8,
      );
      if (row === Math.floor(typed))
        line(
          pen,
          [
            [x + 8 + full * share, top + 4.4 + row * 6],
            [x + 8 + full * share, top + 9.6 + row * 6],
          ],
          INK,
          2,
        );
    }
  });
}

/** A laptop, open, seen from the front: its thin lid and the deck with keys coming toward us. */
function laptop(pen: Pen, look: Look, stuff: Stuff, on: number): void {
  const { cut } = stuff;
  piece(
    pen,
    [
      [-35, -74],
      [35, -74],
      [37, -20],
      [-37, -20],
    ],
    stuff,
    0.15,
  );
  contents(pen, look, on, -31, -70, 62, 45);
  dot(pen, 0, -72, 0.9, cut);
  piece(
    pen,
    [
      [-37, -20],
      [37, -20],
      [47, -4],
      [46, 0],
      [-46, 0],
      [-47, -4],
    ],
    stuff,
    0.15,
  );
  for (let row = 0; row < 3; row += 1) {
    const half = 31 + row * 3.6;
    line(
      pen,
      [
        [-half, -17 + row * 3.6],
        [half, -17 + row * 3.6],
      ],
      cut,
      2,
      [3.6, 1.4],
    );
  }
  shape(
    pen,
    [
      [-11, -6],
      [11, -6],
      [12, -2.4],
      [-12, -2.4],
    ],
    stuff.thread ? INK : WARM[2],
    0.1,
  );
  line(
    pen,
    [
      [-45, -2],
      [45, -2],
    ],
    cut,
    0.7,
  );
}

/** A desk machine of forty years ago: a deep monitor on a flat case, with its keyboard in front. */
function old(pen: Pen, look: Look, stuff: Stuff, on: number): void {
  const { cut } = stuff;
  piece(
    pen,
    [
      [-33, -78],
      [33, -78],
      [35, -30],
      [-35, -30],
    ],
    stuff,
    0.3,
  );
  piece(
    pen,
    [
      [-29, -75],
      [29, -75],
      [30, -35],
      [-30, -35],
    ],
    { ...stuff, body: stuff.thread ? stuff.mid : INK },
    0.2,
  );
  contents(pen, look, on, -26, -72, 52, 34);
  piece(
    pen,
    [
      [-16, -30],
      [16, -30],
      [19, -26],
      [-19, -26],
    ],
    stuff,
    0.1,
  );
  piece(
    pen,
    [
      [-40, -26],
      [40, -26],
      [40, -11],
      [-40, -11],
    ],
    stuff,
    0.2,
  );
  for (const x of [-30, -12])
    line(
      pen,
      [
        [x - 6, -19],
        [x + 6, -19],
      ],
      cut,
      2.4,
    );
  line(
    pen,
    [
      [14, -22],
      [34, -22],
    ],
    cut,
    0.7,
  );
  line(
    pen,
    [
      [14, -19],
      [34, -19],
    ],
    cut,
    0.7,
  );
  line(
    pen,
    [
      [14, -16],
      [34, -16],
    ],
    cut,
    0.7,
  );
  dot(pen, 2, -19, 1.7, on > 0.5 ? CREAM : WARM[2]);
  piece(
    pen,
    [
      [-36, -9],
      [36, -9],
      [42, 0],
      [-42, 0],
    ],
    stuff,
    0.15,
  );
  for (let row = 0; row < 2; row += 1)
    line(
      pen,
      [
        [-33 - row * 2, -6.6 + row * 3.6],
        [33 + row * 2, -6.6 + row * 3.6],
      ],
      cut,
      2,
      [3.2, 1.3],
    );
  cuts(pen, cut, [
    [-30, -76.6, 24, 0.5],
    [-38, -24.6, 30, 0.45],
  ]);
}

/** A computer, a laptop or an old desk machine, dark or at work. */
export const computer: DrawThing = (pen, look) => {
  const stuff = stuffOf(look);
  const on = look.is('on');
  if (look.thread) pen.glow(0, -40, 66, YELLOW_RGB, 0.3);
  if (look.look === 'old') old(pen, look, stuff, on);
  else laptop(pen, look, stuff, on);
};
