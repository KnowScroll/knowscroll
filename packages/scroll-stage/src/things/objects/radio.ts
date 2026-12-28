import { cuts, dot, line, ring, shape, type Spot } from '../../pen/marks.js';
import { INK, PAPER, WARM, YELLOW_LIGHT } from '../../pen/tones.js';
import { cord, faded, piece, round, stuffOf, threadGlow } from '../kit.js';
import type { DrawThing } from '../look.js';

/** A valve wireless in an arched wooden case: cloth grille, lit dial and two knobs. */
export const radio: DrawThing = (pen, look) => {
  const stuff = stuffOf(look);
  const { cut } = stuff;
  const on = look.is('on');
  threadGlow(pen, stuff, 0, -26, 50);
  round(
    pen,
    [
      [-38, -2],
      [-39, -28],
      [-36, -44],
      [-24, -52],
      [0, -55],
      [24, -52],
      [36, -44],
      [39, -28],
      [38, -2],
      [0, -1],
    ],
    stuff,
  );
  for (const x of [-30, 30])
    piece(
      pen,
      [
        [x - 5, -3],
        [x + 5, -3],
        [x + 4, 0],
        [x - 4, 0],
      ],
      stuff,
      0.1,
    );
  // The grille: a sunburst of slats over the loudspeaker cloth.
  const grille: readonly Spot[] = [
    [-27, -26],
    [-24, -41],
    [-13, -48],
    [0, -50],
    [13, -48],
    [24, -41],
    [27, -26],
  ];
  shape(pen, grille, stuff.thread ? INK : WARM[2], 0.1);
  for (const x of [-18, -9, 0, 9, 18])
    cord(
      pen,
      [
        [x * 0.45, -26],
        [x * 0.8, -37],
        [x, -47 + Math.abs(x) * 0.16],
      ],
      stuff.thread ? stuff.body : INK,
      2.4,
    );
  line(pen, [...grille, grille[0]!], cut, 1);
  // The dial, which glows when it is on, with its needle wandering between stations.
  shape(
    pen,
    [
      [-17, -21],
      [17, -21],
      [17, -9],
      [-17, -9],
    ],
    PAPER,
    0.15,
  );
  faded(pen, on, () => {
    pen.glow(0, -15, 30, stuff.thread ? [255, 240, 160] : [235, 216, 172], 0.7);
    shape(
      pen,
      [
        [-17, -21],
        [17, -21],
        [17, -9],
        [-17, -9],
      ],
      stuff.thread ? YELLOW_LIGHT : PAPER,
      0.15,
    );
  });
  for (let mark = -14; mark <= 14; mark += 4)
    line(
      pen,
      [
        [mark, -20],
        [mark, mark % 8 === 2 ? -15 : -17],
      ],
      INK,
      0.7,
    );
  const needle = -6 + Math.sin(look.time * 0.6) * 7 * on;
  line(
    pen,
    [
      [needle, -20.4],
      [needle, -9.6],
    ],
    INK,
    1.6,
  );
  // Off, the glass is dim.
  faded(pen, (1 - on) * 0.55, () =>
    shape(
      pen,
      [
        [-17, -21],
        [17, -21],
        [17, -9],
        [-17, -9],
      ],
      INK,
      0,
    ),
  );
  line(
    pen,
    [
      [-17, -21],
      [17, -21],
      [17, -9],
      [-17, -9],
      [-17, -21],
    ],
    cut,
    0.9,
  );
  for (const x of [-27, 27]) {
    dot(pen, x, -15, 5.4, INK);
    ring(pen, x, -15, 4, 0.8, stuff.thread ? stuff.body : PAPER);
    line(
      pen,
      [
        [x, -15],
        [x + (x < 0 ? -2.6 : 2.2), -17.6 - on],
      ],
      PAPER,
      1.1,
    );
  }
  cuts(pen, cut, [
    [-36, -30, 18, 0.6, -1.45],
    [33, -24, 14, 0.5, -1.7],
    [-30, -4.6, 20, 0.45],
    [12, -4.4, 18, 0.45],
  ]);
  // What comes out of it: notes of sound, rising on each side.
  faded(pen, on, () => {
    for (const side of [-1, 1]) {
      const age = (look.time * 0.5 + (side > 0 ? 0.55 : 0.1)) % 1;
      const x = side * (40 + age * 6);
      const y = -34 - age * 18;
      faded(pen, 1 - age * 0.7, () => {
        dot(pen, x - 2.4, y + 5, 2.6, INK);
        line(
          pen,
          [
            [x, y + 5],
            [x, y - 5],
            [x + 4, y - 2],
          ],
          INK,
          1.3,
        );
      });
    }
  });
};
