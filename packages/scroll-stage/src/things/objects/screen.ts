import { cuts, dot, line, shape, type Spot } from '../../pen/marks.js';
import { chance } from '../../pen/numbers.js';
import type { Pen } from '../../pen/pen.js';
import { INK, PAPER, WARM, YELLOW, YELLOW_LIGHT, YELLOW_RGB } from '../../pen/tones.js';
import { faded, lettered, piece, stuffOf } from '../kit.js';
import type { DrawThing, Look } from '../look.js';

const GLASS: readonly Spot[] = [
  [-88, -122],
  [88, -122],
  [88, -30],
  [-88, -30],
];

/** A picture on the lit screen: its title across the top and a graph climbing under it. */
function showing(pen: Pen, look: Look): void {
  if (look.sign !== '') lettered(pen, look.sign, { x: 0, y: -100, width: 160, most: 18 }, INK);
  else
    cuts(pen, INK, [
      [-60, -106, 120, 3.4],
      [-36, -96, 72, 1.6],
    ]);
  line(
    pen,
    [
      [-72, -88],
      [-72, -40],
      [74, -40],
    ],
    INK,
    1.6,
  );
  const points: Spot[] = [
    [-72, -46],
    [-50, -54],
    [-30, -50],
    [-8, -66],
    [16, -62],
    [40, -76],
    [68, -86],
  ];
  line(pen, points, INK, 2.6);
  // A point that runs along the graph, over and over.
  const along = (look.time * 0.4 + 0.85) % 1;
  const at = along * (points.length - 1);
  const [ax, ay] = points[Math.floor(at)]!;
  const [bx, by] = points[Math.min(points.length - 1, Math.floor(at) + 1)]!;
  dot(pen, ax + (bx - ax) * (at % 1), ay + (by - ay) * (at % 1), 3.6, INK);
}

/** Small squares coming in, row upon row from the bottom, until the screen is full of them; then again. */
function filling(pen: Pen, look: Look, colour: string): void {
  const columns = 17;
  const rows = 9;
  // At rest of time it is a little more than half full.
  const done = ((look.time * 0.11 + 0.6) % 1) * columns * rows * 1.08;
  for (let index = 0; index < columns * rows && index < done; index += 1) {
    const row = Math.floor(index / columns);
    const column = (index * 7) % columns;
    const x = -83.6 + column * 10;
    const y = -40.4 - row * 10;
    const settle = Math.min(1, (done - index) / 5);
    shape(
      pen,
      [
        [x, y - (1 - settle) * 8],
        [x + 7.4, y - (1 - settle) * 8],
        [x + 7.4, y + 7.4 - (1 - settle) * 8],
        [x, y + 7.4 - (1 - settle) * 8],
      ],
      colour,
      0,
    );
    if (chance(index) < 0.14) dot(pen, x + 3.7, y + 3.7 - (1 - settle) * 8, 1.6, PAPER);
  }
  if (look.sign === '') return;
  shape(
    pen,
    [
      [-62, -88],
      [62, -88],
      [62, -64],
      [-62, -64],
    ],
    PAPER,
    0.2,
  );
  line(
    pen,
    [
      [-62, -88],
      [62, -88],
      [62, -64],
      [-62, -64],
      [-62, -88],
    ],
    INK,
    1.6,
  );
  lettered(pen, look.sign, { x: 0, y: -71, width: 112, most: 18 }, INK);
}

/** A great screen on its stand: dark, showing, or filling with small squares. */
export const screen: DrawThing = (pen, look) => {
  const stuff = stuffOf(look);
  const { cut } = stuff;
  const on = look.is('on');
  const fill = look.is('filling');
  const lit = Math.min(1, on + fill);
  if (look.thread) pen.glow(0, -76, 130, YELLOW_RGB, 0.3);
  // Two feet and their posts.
  for (const side of [-1, 1]) {
    piece(
      pen,
      [
        [side * 48, -24],
        [side * 56, -24],
        [side * 58, -4],
        [side * 46, -4],
      ],
      stuff,
      0.1,
    );
    piece(
      pen,
      [
        [side * 34, -5],
        [side * 70, -5],
        [side * 72, 0],
        [side * 32, 0],
      ],
      stuff,
      0.2,
    );
  }
  piece(
    pen,
    [
      [-95, -130],
      [95, -130],
      [95, -22],
      [-95, -22],
    ],
    stuff,
    0.3,
  );
  shape(pen, GLASS, WARM[3], 0.1);
  line(
    pen,
    [
      [-80, -48],
      [-80, -112],
      [-52, -115],
    ],
    WARM[1],
    2,
  );
  line(
    pen,
    [
      [-72, -44],
      [-72, -70],
    ],
    WARM[1],
    1,
  );
  faded(pen, lit, () => {
    pen.glow(0, -76, 140, look.thread ? YELLOW_RGB : [235, 216, 172], 0.35);
    shape(pen, GLASS, look.thread ? YELLOW_LIGHT : PAPER, 0.1);
  });
  faded(pen, on, () => showing(pen, look));
  faded(pen, fill, () => filling(pen, look, look.thread ? INK : WARM[3]));
  line(pen, [...GLASS, GLASS[0]!], cut, 1.2);
  dot(pen, 0, -26, 1.8, lit > 0.5 ? (look.thread ? YELLOW : PAPER) : WARM[2]);
  cuts(pen, cut, [
    [-90, -126.6, 60, 0.7],
    [30, -126.8, 40, 0.5],
  ]);
};
