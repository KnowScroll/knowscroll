import { box, cuts, dot, line } from '../../pen/marks.js';
import type { Pen } from '../../pen/pen.js';
import { INK, WARM } from '../../pen/tones.js';
import { cord, lettered } from '../kit.js';
import { handwriting } from './letter.js';
import { chart, map, newspaper } from './paper-printed.js';
import { cutOut, inTurn, type Sheet } from './paper-sheet.js';

function page(pen: Pen, { skin, written, sign }: Sheet): void {
  cutOut(
    pen,
    [
      [-30, 0],
      [-32, -82],
      [18, -84],
      [31, -71],
      [30, -1],
    ],
    skin,
  );
  // The turned-down corner.
  cutOut(
    pen,
    [
      [18, -84],
      [31, -71],
      [17, -70],
    ],
    WARM[0],
    1,
  );
  cuts(pen, WARM[1], [
    [24, -6, 56, 0.9, -1.55],
    [-24, -4, 30, 0.6, -0.05],
  ]);
  if (sign !== '') lettered(pen, sign, { x: -5, y: -68, width: 40, most: 9 }, INK);
  const rows = [-60, -52, -44, -36, -28, -20];
  inTurn(pen, written, [
    ...(sign === '' ? [() => handwriting(pen, -22, -71, 26, INK, 9)] : []),
    ...rows.map((y, row) => () => handwriting(pen, -23, y, row % 3 === 2 ? 30 : 46, INK, row)),
    () =>
      cord(
        pen,
        [
          [-2, -10],
          [4, -14],
          [8, -8],
          [14, -13],
          [21, -11],
        ],
        INK,
        0.9,
      ),
  ]);
}

function ticket(pen: Pen, { skin, written, sign }: Sheet): void {
  cutOut(
    pen,
    [
      [-33, -4],
      [-33, -20],
      [-28, -23],
      [-28, -27],
      [-33, -30],
      [-33, -46],
      [33, -48],
      [33, -32],
      [28, -29],
      [28, -25],
      [33, -22],
      [33, -6],
    ],
    skin,
  );
  line(
    pen,
    [
      [-30, -8],
      [-30, -17],
    ],
    INK,
    0.7,
  );
  line(
    pen,
    [
      [14, -47],
      [14, -5],
    ],
    INK,
    0.9,
    [2.4, 2],
  );
  line(
    pen,
    [
      [-24, -42],
      [9, -42.6],
    ],
    INK,
    1,
  );
  line(
    pen,
    [
      [-24, -10],
      [9, -10.6],
    ],
    INK,
    1,
  );
  if (sign !== '') lettered(pen, sign, { x: -7, y: -23, width: 32, most: 11 }, INK);
  inTurn(pen, written, [
    () => (sign === '' ? lettered(pen, 'ADMIT ONE', { x: -7, y: -30, width: 32, most: 8 }, INK) : undefined),
    () => handwriting(pen, -22, -16.6, 28, INK, 4),
    () => {
      for (let bar = 0; bar < 8; bar += 1) box(pen, 18 + bar * 1.5, -34, bar % 3 === 0 ? 1.1 : 0.5, 17, INK, 0);
    },
    () => dot(pen, -20, -35, 2.6, INK),
  ]);
}

/** Each kind of sheet with how high it stands at its middle, which is where a tear would start. */
export const PAPERS: Readonly<
  Record<string, { readonly top: number; readonly draw: (pen: Pen, sheet: Sheet) => void }>
> = {
  page: { top: 83, draw: page },
  ticket: { top: 47, draw: ticket },
  chart: { top: 82.4, draw: chart },
  newspaper: { top: 79.4, draw: newspaper },
  map: { top: 74, draw: map },
};
