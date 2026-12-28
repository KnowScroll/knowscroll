import { line, shape, type Spot } from '../../pen/marks.js';
import { mix, ramp } from '../../pen/numbers.js';
import type { Pen } from '../../pen/pen.js';
import { INK, PAPER, WARM } from '../../pen/tones.js';
import { sweeps } from '../carve.js';
import { cord, faded, lettered, stuffOf, threadGlow, type Stuff } from '../kit.js';
import type { DrawThing } from '../look.js';
import { handwriting } from './letter.js';

/** A shape with its black edge, for paper and boards alike. */
function leaf(pen: Pen, spots: readonly Spot[], colour: string): void {
  shape(pen, spots, colour, 0.2);
  line(pen, [...spots, spots[0]!], INK, 1.2);
}

/** A thick book lying shut: the pages show their edges under the cover, whose top carries the title. */
function drawShut(pen: Pen, stuff: Stuff, sign: string): void {
  const { body, cut } = stuff;
  // The lower board, the block of pages and its many leaves.
  leaf(
    pen,
    [
      [-39, 0],
      [-41, -3.6],
      [38, -3.6],
      [40, 0],
    ],
    body,
  );
  leaf(
    pen,
    [
      [-38, -3.6],
      [-38, -17],
      [37, -17],
      [37, -3.6],
    ],
    PAPER,
  );
  for (const y of [-14.4, -11.6, -8.8, -6])
    line(
      pen,
      [
        [-33, y],
        [36, y - 0.3],
      ],
      WARM[1],
      0.55,
    );
  cord(
    pen,
    [
      [37, -17],
      [34.6, -10],
      [37, -3.6],
    ],
    INK,
    1.1,
  );
  // The ribbon that marks a place.
  shape(
    pen,
    [
      [18, -10],
      [22.6, -10],
      [23, 0.6],
      [20.6, -2],
      [18.4, 0.6],
    ],
    stuff.thread ? INK : PAPER,
    0,
  );
  line(
    pen,
    [
      [18, -10],
      [18.4, 0.6],
      [20.6, -2],
      [23, 0.6],
      [22.6, -10],
    ],
    INK,
    0.8,
  );
  // The rounded spine with its raised bands, and the top board seen from a little above.
  leaf(
    pen,
    [
      [-42, -3],
      [-42, -19],
      [-40, -22],
      [-34, -22],
      [-34, -2],
    ],
    body,
  );
  for (const y of [-17, -13, -9])
    line(
      pen,
      [
        [-41.4, y],
        [-35, y],
      ],
      cut,
      0.9,
    );
  leaf(
    pen,
    [
      [-42, -20],
      [-32, -38],
      [40, -38],
      [40, -19],
      [38, -16.4],
      [-40, -16.4],
    ],
    body,
  );
  sweeps(pen, cut, [
    [[-38.4, -20], [-33.4, -28], [-29.6, -35.4], 1],
    [[-26, -18.8], [4, -19.6], [35, -18.8], 0.6],
  ]);
  line(
    pen,
    [
      [-24.6, -34.6],
      [34, -34.6],
      [34, -22.4],
      [-31.4, -22.4],
      [-24.6, -34.6],
    ],
    cut,
    0.8,
  );
  if (sign !== '') lettered(pen, sign, { x: 2, y: -25.6, width: 52, most: 9 }, stuff.thread ? INK : PAPER);
  else
    sweeps(pen, cut, [
      [[-12, -28.4], [2, -31.6], [16, -28.4], 1.1],
      [[-9, -28], [2, -25.6], [13, -28], 0.8],
    ]);
}

/** The same book open flat: two leaves that swell from the gutter, on the spread boards. */
function drawOpen(pen: Pen, stuff: Stuff, sign: string, open: number): void {
  const { body, cut } = stuff;
  /** Each corner goes from where it is on the shut book to where it is on the open one. */
  const way = (from: Spot, to: Spot): Spot => [mix(from[0], to[0], open), mix(from[1], to[1], open)];
  for (const side of [-1, 1]) {
    const at = (x: number, y: number): Spot => [side * x, y];
    leaf(
      pen,
      [
        way(at(0, 0), at(0, 0.4)),
        way(at(40, 0), at(42, -5)),
        way(at(40, -16), at(40, -30)),
        way(at(0, -16), at(0, -7)),
      ],
      body,
    );
    // The stacked leaves under the top one.
    leaf(
      pen,
      [
        way(at(0, -3), at(0, -3)),
        way(at(37, -3), at(39.6, -8)),
        way(at(37, -17), at(37.6, -31)),
        way(at(0, -17), at(0, -9)),
      ],
      PAPER,
    );
  }
  for (const side of [-1, 1]) {
    const at = (x: number, y: number): Spot => [side * x, y];
    const top: readonly Spot[] = [
      way(at(0, -17), at(0, -11)),
      way(at(12, -17), at(9, -30)),
      way(at(25, -17), at(22, -36)),
      way(at(37, -17), at(37, -33)),
    ];
    pen.beginPath();
    pen.moveTo(...way(at(0, -5), at(0, -5)));
    pen.lineTo(...top[0]!);
    pen.bezierCurveTo(...top[1]!, ...top[2]!, ...top[3]!);
    pen.lineTo(...way(at(37, -5), at(38.4, -12)));
    pen.quadraticCurveTo(...way(at(18, -5), at(18, -15)), ...way(at(0, -5), at(0, -5)));
    pen.closePath();
    pen.fill(PAPER);
    pen.stroke(INK, 1.2);
    faded(pen, ramp(0.55, 1, open), () => {
      const rows = side < 0 && sign !== '' ? [1, 2, 3] : [0, 1, 2, 3];
      for (const row of rows)
        handwriting(pen, side < 0 ? -33 : 6, -27.4 + row * 5 + (side < 0 ? 0.6 : 0), 27, INK, row + side + 2);
    });
  }
  line(
    pen,
    [
      [0, -10],
      [0, -3],
    ],
    INK,
    1.4,
  );
  sweeps(pen, cut, [
    [[-38, -5.4], [-20, -3.6], [-4, -1.4], 0.7],
    [[38, -5.4], [20, -3.6], [4, -1.4], 0.7],
  ]);
  faded(pen, ramp(0.55, 1, open), () => lettered(pen, sign, { x: -19.6, y: -26.4, width: 27, most: 6.4 }, INK));
}

/** A book that lies shut with its title up, and opens to two written pages. */
export const book: DrawThing = (pen, look) => {
  const stuff = stuffOf(look);
  const open = look.is('open');
  threadGlow(pen, stuff, 0, -18, 54);
  if (open < 0.02) drawShut(pen, stuff, look.sign);
  else drawOpen(pen, stuff, look.sign, ramp(0, 1, open));
};
