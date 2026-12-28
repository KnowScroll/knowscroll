import { box, cuts, dot, line, ring, shape, type Spot } from '../../pen/marks.js';
import type { Pen } from '../../pen/pen.js';
import { INK, PAPER, WARM } from '../../pen/tones.js';
import { lettered } from '../kit.js';
import type { Look } from '../look.js';

/** The strip at the top of any page: three dots and the long box for the address. */
function topBar(pen: Pen): void {
  box(pen, -87, -121, 174, 12, WARM[0], 0.1);
  line(
    pen,
    [
      [-87, -109],
      [87, -109],
    ],
    INK,
    1.4,
  );
  for (const x of [-80, -73, -66]) dot(pen, x, -115, 2.4, INK);
  box(pen, -56, -119, 134, 8, PAPER, 0.1);
}

/** A picture in its frame: the sun over two hills. */
function picture(pen: Pen, x: number, y: number, width: number, height: number): void {
  box(pen, x, y, width, height, INK, 0.15);
  shape(
    pen,
    [
      [x + 3, y + height - 3],
      [x + width * 0.34, y + height * 0.34],
      [x + width * 0.52, y + height * 0.66],
      [x + width * 0.68, y + height * 0.5],
      [x + width - 3, y + height - 3],
    ],
    PAPER,
    0.1,
  );
  dot(pen, x + width * 0.76, y + height * 0.26, height * 0.11, PAPER);
}

/** A page as anybody knows it: the bar, a heading, a picture beside lines of text, and two smaller blocks below. */
export function webPage(pen: Pen, sign: string): void {
  topBar(pen);
  if (sign === '') cuts(pen, INK, [[-78, -101.6, 96, 3]]);
  else lettered(pen, sign, { x: 0, y: -97, width: 156, most: 13 }, INK);
  picture(pen, -78, -92, 72, 36);
  for (const [row, long] of [76, 68, 74, 50].entries())
    line(
      pen,
      [
        [3, -88 + row * 9],
        [3 + long, -88 + row * 9],
      ],
      INK,
      2.6,
    );
  for (const x of [-78, 3]) {
    box(pen, x, -50, 75, 16, WARM[1], 0.15);
    box(pen, x + 4, -46, 9, 8, INK, 0.1);
    cuts(pen, INK, [
      [x + 18, -44.6, 50, 1.4],
      [x + 18, -39.4, 36, 1],
    ]);
  }
}

/** A title and a line climbing under it, with a point that runs along it over and over. */
export function chart(pen: Pen, look: Look): void {
  if (look.sign === '')
    cuts(pen, INK, [
      [-60, -106, 120, 3.4],
      [-36, -96, 72, 1.6],
    ]);
  else lettered(pen, look.sign, { x: 0, y: -100, width: 160, most: 18 }, INK);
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
  const points: readonly Spot[] = [
    [-72, -46],
    [-50, -54],
    [-30, -50],
    [-8, -66],
    [16, -62],
    [40, -76],
    [68, -86],
  ];
  line(pen, points, INK, 2.6);
  const at = ((look.time * 0.4 + 0.85) % 1) * (points.length - 1);
  const [ax, ay] = points[Math.floor(at)]!;
  const [bx, by] = points[Math.min(points.length - 1, Math.floor(at) + 1)]!;
  dot(pen, ax + (bx - ax) * (at % 1), ay + (by - ay) * (at % 1), 3.6, INK);
}

/** A page that did not load: nothing on it but the sign of a picture torn in two, with a cross beside the tear. */
export function brokenPage(pen: Pen): void {
  topBar(pen);
  for (const side of [-1, 1]) {
    const edge: readonly Spot[] = [
      [2, -99],
      [-6, -86],
      [5, -74],
      [-5, -60],
      [1, -46],
    ];
    const half: readonly Spot[] = [[side * 34, -99], ...edge, [side * 34, -46]];
    const moved = half.map(([x, y]) => [x + side * 7, y + side * 3] as const);
    shape(pen, moved, WARM[0], 0.1);
    line(pen, [...moved, moved[0]!], INK, 2.6);
    shape(
      pen,
      [
        [side * 37, -52 + side * 3],
        [side * 26, -72 + side * 3],
        [side * 11, -52 + side * 3],
      ],
      INK,
      0.1,
    );
  }
  ring(pen, 30, -87, 6, 3, INK);
  for (const lean of [-1, 1])
    line(
      pen,
      [
        [52, -86 - lean * 12],
        [76, -86 + lean * 12],
      ],
      INK,
      5,
    );
}
