import { box, cuts, dot, line, ring, shape, type Spot } from '../../pen/marks.js';
import { clamp } from '../../pen/numbers.js';
import type { Pen } from '../../pen/pen.js';
import { INK, PAPER, WARM, YELLOW } from '../../pen/tones.js';
import { cord, faded, lettered } from '../kit.js';
import type { Look } from '../look.js';
import { handwriting } from './letter.js';

export interface Sheet {
  /** The paper itself: yellow when it is the thread. */
  readonly skin: string;
  /** How far it has been written on, 0 to 1. */
  readonly written: number;
  readonly sign: string;
}

export const sheetOf = (look: Look): Sheet => ({
  skin: look.thread ? YELLOW : PAPER,
  written: clamp(look.is('written') + look.is('torn')),
  sign: look.sign,
});

export function cutOut(pen: Pen, spots: readonly Spot[], colour: string, edge = 1.4): void {
  shape(pen, spots, colour, 0.3);
  line(pen, [...spots, spots[0]!], INK, edge);
}

/** Draws each line only once the writing has come that far. */
function inTurn(pen: Pen, written: number, strokes: readonly (() => void)[]): void {
  strokes.forEach((stroke, index) => faded(pen, written * (strokes.length + 1) - index - 0.6, stroke));
}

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

function chart(pen: Pen, { skin, written, sign }: Sheet): void {
  cutOut(
    pen,
    [
      [-30, 0],
      [-31, -82],
      [31, -83],
      [30, 0],
    ],
    skin,
  );
  for (const x of [-20, 20]) dot(pen, x, -78, 2.2, INK);
  if (sign !== '') lettered(pen, sign, { x: 0, y: -66, width: 48, most: 9 }, INK);
  line(
    pen,
    [
      [-22, -62],
      [-22, -14],
      [25, -14],
    ],
    INK,
    1.6,
  );
  for (let mark = 0; mark < 5; mark += 1) {
    line(
      pen,
      [
        [-24.4, -22 - mark * 9],
        [-22, -22 - mark * 9],
      ],
      INK,
      0.8,
    );
    line(
      pen,
      [
        [-13 + mark * 9, -14],
        [-13 + mark * 9, -11.6],
      ],
      INK,
      0.8,
    );
  }
  const heights = [10, 17, 13, 27, 40] as const;
  heights.forEach((height, bar) => {
    const risen = clamp(written * 6 - bar);
    if (risen > 0) box(pen, -17 + bar * 8.6, -14 - height * risen, 5, height * risen, INK, 0.2);
    if (risen > 0) cuts(pen, WARM[0], [[-15.6 + bar * 8.6, -15.6, Math.max(0, height * risen - 4), 0.5, -Math.PI / 2]]);
  });
  faded(pen, clamp(written * 3 - 2), () => {
    line(
      pen,
      [
        [-15, -32],
        [-6, -40],
        [2, -37],
        [11, -52],
        [21, -61],
      ],
      INK,
      1.5,
    );
    shape(
      pen,
      [
        [24, -64.6],
        [16.6, -61.6],
        [21.4, -56],
      ],
      INK,
      0,
    );
  });
  faded(pen, written, () => handwriting(pen, -18, -5.4, 34, INK, 5));
}

function newspaper(pen: Pen, { skin, written, sign }: Sheet): void {
  cutOut(
    pen,
    [
      [-28, 0],
      [-34, -6],
      [-34, -80],
      [-28, -78],
    ],
    WARM[0],
    1.1,
  );
  cutOut(
    pen,
    [
      [-28, 0],
      [-29, -78],
      [32, -81],
      [33, -2],
    ],
    skin,
  );
  cuts(pen, WARM[1], [
    [-31, -10, 62, 1, -1.57],
    [2, -40, 29, 0.6, 0],
  ]);
  line(
    pen,
    [
      [-24, -66],
      [28, -68],
    ],
    INK,
    1.2,
  );
  line(
    pen,
    [
      [-24, -63.6],
      [28, -65.6],
    ],
    INK,
    0.5,
  );
  lettered(pen, sign, { x: 2, y: -69.6, width: 50, most: 10 }, INK);
  const column = (x: number, top: number, rows: number) => (): void => {
    for (let row = 0; row < rows; row += 1) box(pen, x, top + row * 4.2, 15.4 - ((row * 5) % 4), 1.6, INK, 0.3);
  };
  inTurn(pen, written, [
    () => (sign === '' ? lettered(pen, 'THE DAILY', { x: 2, y: -69.6, width: 50, most: 10 }, INK) : undefined),
    () => box(pen, -24, -60, 50, 5.4, INK, 0.4),
    () => {
      cutOut(
        pen,
        [
          [-23, -50],
          [2, -50.6],
          [2.4, -32],
          [-23, -31.4],
        ],
        INK,
        0.6,
      );
      cuts(pen, PAPER, [
        [-20, -36, 8, 1.4, -0.7],
        [-14, -41, 9, 1.6, 0.6],
        [-9, -34, 7, 1, -0.9],
      ]);
      dot(pen, -5, -45, 2.2, PAPER);
    },
    column(-23, -27, 6),
    column(7, -50, 11),
    column(-4, -27, 6),
  ]);
}

function map(pen: Pen, { skin, written, sign }: Sheet): void {
  // Four panels folded to and fro: every other one lies in shade.
  const xs = [-32, -16, 0, 16, 32] as const;
  const tops = [-72, -80, -72, -80, -72] as const;
  for (let panel = 0; panel < 4; panel += 1) {
    const [left, right] = [xs[panel]!, xs[panel + 1]!];
    const colour = panel % 2 === 1 && skin === PAPER ? WARM[0] : skin;
    cutOut(
      pen,
      [
        [left, tops[panel]!],
        [right, tops[panel + 1]!],
        [right, tops[panel + 1]! + 72],
        [left, tops[panel]! + 72],
      ],
      colour,
      1.1,
    );
  }
  if (sign !== '') lettered(pen, sign, { x: 0, y: -63, width: 46, most: 8 }, INK);
  inTurn(pen, written, [
    () =>
      cord(
        pen,
        [
          [-32, -52],
          [-22, -55],
          [-18, -46],
          [-8, -43],
          [-9, -33],
          [2, -27],
          [0, -16],
          [9, -12],
          [10, -8],
        ],
        INK,
        1.5,
      ),
    () => {
      for (const [x, y] of [
        [-24, -40],
        [-22, -30],
        [-26, -22],
        [-15, -20],
        [-20, -12],
      ] as const)
        cuts(pen, INK, [
          [x - 3, y, 3.6, 0.6, -0.8],
          [x - 0.4, y - 2.6, 3.6, 0.6, 0.8],
        ]);
    },
    () =>
      cord(
        pen,
        [
          [-24, -64],
          [-10, -58],
          [2, -44],
          [14, -46],
          [22, -32],
        ],
        INK,
        1,
      ),
    () => {
      line(
        pen,
        [
          [-22, -7],
          [-6, -12],
          [6, -24],
          [10, -36],
          [20, -30],
        ],
        INK,
        1.5,
        [2.2, 2.2],
      );
      for (const angle of [0.8, -0.8])
        line(
          pen,
          [
            [20 - Math.cos(angle) * 4, -30 - Math.sin(angle) * 4],
            [20 + Math.cos(angle) * 4, -30 + Math.sin(angle) * 4],
          ],
          INK,
          2,
        );
    },
    () => {
      ring(pen, 22, -60, 5, 0.8, INK);
      shape(
        pen,
        [
          [22, -67],
          [23.6, -60],
          [22, -58.6],
          [20.4, -60],
        ],
        INK,
        0,
      );
    },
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
