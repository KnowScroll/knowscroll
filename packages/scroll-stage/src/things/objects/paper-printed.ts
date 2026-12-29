import { box, cuts, dot, line, ring, shape } from '../../pen/marks.js';
import { clamp } from '../../pen/numbers.js';
import type { Pen } from '../../pen/pen.js';
import { INK, PAPER, WARM } from '../../pen/tones.js';
import { cord, faded, lettered } from '../kit.js';
import { handwriting } from './letter.js';
import { cutOut, inTurn, type Sheet } from './paper-sheet.js';

export function chart(pen: Pen, { skin, written, sign }: Sheet): void {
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

export function newspaper(pen: Pen, { skin, written, sign }: Sheet): void {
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
  lettered(pen, sign === '' ? 'THE DAILY' : sign, { x: 2, y: -69.6, width: 50, most: 10 }, INK);
  for (const x of [-6.5, 4.5]) box(pen, x, -59, 0.6, 52, WARM[1], 0);
  const column = (x: number, top: number, rows: number) => (): void => {
    for (let row = 0; row < rows; row += 1) box(pen, x, top + row * 4.2, 15.4 - ((row * 5) % 4), 1.6, INK, 0.3);
  };
  inTurn(pen, written, [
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

function compass(pen: Pen): void {
  ring(pen, 22, -60, 5, 0.8, INK);
  shape(
    pen,
    [
      [22, -68],
      [23.8, -60],
      [22, -53],
      [20.2, -60],
    ],
    INK,
    0,
  );
  cuts(pen, INK, [[15.6, -60, 12.8, 1.2]]);
}

export function map(pen: Pen, { skin, written, sign }: Sheet): void {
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
  for (const y of [-54, -36, -18])
    line(
      pen,
      [
        [-30, y],
        [30, y - 1],
      ],
      WARM[1],
      0.6,
      [2.4, 2.4],
    );
  compass(pen);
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
  ]);
}
