import { box, cuts, dot, line, ring } from '../../pen/marks.js';
import type { Pen } from '../../pen/pen.js';
import { INK, PAPER, WARM } from '../../pen/tones.js';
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
  // A page with writing on it has to say so from across the room: a heavy heading, close lines and a seal with its ribbons.
  const rows = [-60, -53, -46, -39, -32, -25];
  inTurn(pen, written, [
    ...(sign === '' ? [() => box(pen, -20, -74, 30, 5.4, INK, 0.4)] : []),
    ...rows.map((y, row) => () => handwriting(pen, -23, y, row % 3 === 2 ? 30 : 46, INK, row, 1.5)),
    () => sealed(pen),
  ]);
}

/** A round seal in black wax with its two ribbons, and the signature beside it. */
function sealed(pen: Pen): void {
  for (const lean of [-1, 1])
    cutOut(
      pen,
      [
        [-14 + lean * 2, -13],
        [-14 + lean * 9, -2.6],
        [-14 + lean * 5.4, -4],
        [-14 + lean * 3, -1.6],
        [-14 - lean * 2, -12],
      ],
      INK,
      0.6,
    );
  dot(pen, -14, -14, 6.4, INK);
  ring(pen, -14, -14, 4, 0.7, PAPER);
  dot(pen, -14, -14, 1.4, PAPER);
  cord(
    pen,
    [
      [2, -12],
      [8, -17],
      [12, -10],
      [18, -16],
      [24, -13],
    ],
    INK,
    1.5,
  );
}

/** A scrap torn from something larger, with a scribble that runs uphill and a word crossed out: written in the dark, for nobody else. */
function note(pen: Pen, { skin, written, sign }: Sheet): void {
  cutOut(
    pen,
    [
      [-23, 0],
      [-25, -38],
      [-19, -47],
      [-12, -44],
      [-5, -49],
      [3, -45],
      [11, -50],
      [22, -46],
      [25, -3],
    ],
    skin,
  );
  cuts(pen, WARM[1], [
    [17, -8, 32, 0.8, -1.5],
    [-20, -20, 14, 0.6, -1.4],
  ]);
  if (sign !== '') lettered(pen, sign, { x: 0, y: -36, width: 36, most: 9 }, INK);
  const lines = [
    { x: -18, y: -34, width: 30, lean: -0.12 },
    { x: -15, y: -25, width: 33, lean: -0.05 },
    { x: -19, y: -17, width: 24, lean: 0.09 },
    { x: -10, y: -8, width: 27, lean: -0.1 },
  ];
  inTurn(pen, written, [
    ...lines.slice(sign === '' ? 0 : 1).map(({ x, y, width, lean }, row) => () => {
      pen.save();
      pen.translate(x, y);
      pen.rotate(lean);
      handwriting(pen, 0, 0, width, INK, row * 2 + 1, 1.9);
      pen.restore();
    }),
    () => {
      for (const slip of [0, 2.2])
        line(
          pen,
          [
            [-17, -15.5 - slip],
            [2, -19 + slip],
          ],
          INK,
          1.3,
        );
    },
    () => dot(pen, 14, -14, 2.2, INK),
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
  note: { top: 47, draw: note },
  ticket: { top: 47, draw: ticket },
  chart: { top: 82.4, draw: chart },
  newspaper: { top: 79.4, draw: newspaper },
  map: { top: 74, draw: map },
};
