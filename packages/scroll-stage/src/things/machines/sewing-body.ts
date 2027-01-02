import { cuts, dot, line, ring } from '../../pen/marks.js';
import { TAU } from '../../pen/numbers.js';
import type { Pen } from '../../pen/pen.js';
import { INK, PAPER } from '../../pen/tones.js';
import { sweeps } from '../carve.js';
import { cord, piece, round, type Stuff } from '../kit.js';
import { pin } from './linkage.js';

/** The height of the top of the bed plate. */
export const BED = -30;

/** The wooden case it sits on, with its drawer. */
export function stand(pen: Pen, stuff: Stuff): void {
  const { cut } = stuff;
  piece(
    pen,
    [
      [-78, -22],
      [78, -22],
      [76, -3],
      [-76, -3],
    ],
    stuff,
    0.3,
  );
  for (const x of [-70, 62])
    piece(
      pen,
      [
        [x, -3],
        [x + 8, -3],
        [x + 7, 0],
        [x + 1, 0],
      ],
      stuff,
      0.1,
    );
  line(
    pen,
    [
      [-24, -18],
      [30, -18],
      [30, -7],
      [-24, -7],
      [-24, -18],
    ],
    cut,
    0.9,
  );
  dot(pen, 3, -12.6, 2.2, cut);
  cuts(pen, cut, [
    [-70, -15, 34, 0.5],
    [40, -10, 30, 0.5],
    [-60, -8, 24, 0.4],
  ]);
  // The bed plate.
  piece(
    pen,
    [
      [-84, BED],
      [84, BED],
      [84, -22],
      [-84, -22],
    ],
    stuff,
    0.2,
  );
  line(
    pen,
    [
      [-82, BED + 1.6],
      [82, BED + 1.6],
    ],
    cut,
    0.9,
  );
}

/** The cast head: the pillar, the arm reaching out and the needle end, with gilt scrolls on the arm. */
export function head(pen: Pen, stuff: Stuff): void {
  const { cut } = stuff;
  round(
    pen,
    [
      [38, BED],
      [40, -50],
      [38, -76],
      [24, -84],
      [-8, -85],
      [-40, -84],
      [-44, -66],
      [-50, -58],
      [-66, -58],
      [-70, -74],
      [-68, -96],
      [-56, -104],
      [-30, -102],
      [10, -106],
      [42, -104],
      [62, -96],
      [66, -76],
      [62, -48],
      [66, BED],
    ],
    stuff,
  );
  piece(
    pen,
    [
      [34, BED - 6],
      [70, BED - 6],
      [72, BED],
      [32, BED],
    ],
    stuff,
    0.15,
  );
  // Scrollwork along the arm.
  for (const x of [-34, -8, 18]) {
    cord(
      pen,
      [
        [x - 9, -94],
        [x - 4, -99],
        [x + 1, -94],
        [x - 3, -91],
        [x - 4, -94],
      ],
      cut,
      0.8,
    );
    cord(
      pen,
      [
        [x + 1, -94],
        [x + 6, -89],
        [x + 11, -93],
        [x + 9, -96],
      ],
      cut,
      0.8,
    );
  }
  cord(
    pen,
    [
      [46, -88],
      [56, -76],
      [50, -64],
      [56, -52],
      [52, -44],
    ],
    cut,
    0.8,
  );
  sweeps(pen, stuff.thread ? PAPER : cut, [
    [[-64, -92], [-40, -101], [-10, -101.6], 1.4],
    [[60, -86], [61, -70], [57, -52], 1.4],
    [[-66, -84], [-66.6, -72], [-63, -62], 1],
  ]);
  dot(pen, -57, -76, 6.4, INK);
  ring(pen, -57, -76, 4.4, 0.8, cut);
}

/** The hand wheel at the right end, seen at a slant, its spokes going round. */
export function handWheel(pen: Pen, turn: number, stuff: Stuff): void {
  line(
    pen,
    [
      [62, -68],
      [74, -68],
    ],
    INK,
    8,
  );
  pen.beginPath();
  pen.ellipse(75, -68, 8.6, 23, 0, 0, TAU);
  pen.stroke(INK, 6);
  if (stuff.thread) pen.stroke(stuff.body, 3.6);
  pen.beginPath();
  pen.ellipse(75, -68, 6, 19.6, 0, 0, TAU);
  pen.stroke(stuff.cut, 0.7);
  for (let spoke = 0; spoke < 4; spoke += 1) {
    const angle = turn + (spoke / 4) * TAU;
    line(
      pen,
      [
        [75, -68],
        [75 + Math.cos(angle) * 6.6, -68 + Math.sin(angle) * 20],
      ],
      INK,
      3.4,
    );
    line(
      pen,
      [
        [75, -68],
        [75 + Math.cos(angle) * 6, -68 + Math.sin(angle) * 18],
      ],
      stuff.thread ? stuff.body : stuff.cut,
      1.1,
    );
  }
  pin(pen, [75, -68], 3.4, stuff);
}
