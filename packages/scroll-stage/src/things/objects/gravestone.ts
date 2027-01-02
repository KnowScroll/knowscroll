import { blob, cuts, dot, gouge, line, shape, type Spot } from '../../pen/marks.js';
import { series } from '../../pen/numbers.js';
import type { Pen } from '../../pen/pen.js';
import { GOLD, INK, type Tones, WARM, YELLOW } from '../../pen/tones.js';
import { lettered, threadGlow, stuffOf, turned } from '../kit.js';
import type { DrawThing } from '../look.js';

/** The headstone: round at the top, pale, with a black edge and its own shadow down one side. */
const STONE: readonly Spot[] = [
  [-16, 0],
  [-17, -34],
  [-19, -36],
  [-17, -38],
  [-14, -47],
  [-7, -52.6],
  [0, -54],
  [7, -52.6],
  [14, -47],
  [17, -38],
  [19, -36],
  [17, -34],
  [16, 0],
];

function stone(pen: Pen, sign: string, { ink }: Tones): void {
  shape(pen, STONE, WARM[0], 0.35);
  line(pen, [...STONE, STONE[0]!], ink, 1.8);
  shape(
    pen,
    [
      [9, -1],
      [10, -35],
      [9, -48],
      [14, -46],
      [16.4, -37],
      [15.4, -1],
    ],
    WARM[1],
    0.3,
  );
  // A cross cut at the head; under it a name, or the old letters for rest in peace.
  for (const [from, to] of [
    [
      [-2, -47],
      [-2, -35],
    ],
    [
      [-6.4, -43],
      [2.4, -43],
    ],
  ] as const)
    line(pen, [from, to], INK, 2.6);
  lettered(pen, sign === '' ? 'R.I.P.' : sign, { x: -2, y: -24, width: 24, most: 9 }, INK);
  line(
    pen,
    [
      [-12, -18],
      [8, -18],
    ],
    WARM[2],
    1,
  );
  line(
    pen,
    [
      [-10, -13],
      [6, -13],
    ],
    WARM[2],
    1,
  );
  // Age: a crack and two patches of moss.
  line(
    pen,
    [
      [-16, -28],
      [-11, -25],
      [-12, -21],
      [-9, -18],
    ],
    INK,
    0.6,
  );
  for (const [x, y] of [
    [-13, -6],
    [6, -50],
  ] as const)
    cuts(pen, WARM[2], [
      [x, y, 4, 1.2, 0.3],
      [x + 1, y + 2, 3, 0.9, -0.2],
    ]);
}

/** The long low heap of the grave, and the grass that has taken it. */
function mound(pen: Pen, { ink, cut }: Tones): void {
  blob(
    pen,
    [
      [-23, 0.6],
      [-19, -5],
      [-6, -7.4],
      [12, -6.6],
      [21, -3.6],
      [23, 0.6],
    ],
    ink,
  );
  const next = series(31);
  pen.beginPath();
  for (let tuft = 0; tuft < 13; tuft += 1) {
    const x = -22 + tuft * 3.6 + next() * 2;
    for (const lean of [-0.45, 0, 0.45]) gouge(pen, x, -2 - next() * 3, 4 + next() * 4, 0.8, -Math.PI / 2 + lean);
  }
  pen.fill(ink);
  cuts(pen, cut, [
    [-15, -3, 9, 0.5, -0.12],
    [3, -3.4, 11, 0.5, 0.1],
  ]);
}

/** Flowers somebody has laid there: the thread of a story about the one who is gone. */
function flowers(pen: Pen): void {
  for (const [x, y] of [
    [-11, -9],
    [-6, -11.4],
    [-1.4, -8.4],
  ] as const) {
    line(
      pen,
      [
        [x, y],
        [6, -2],
      ],
      INK,
      0.9,
    );
    for (let petal = 0; petal < 5; petal += 1) {
      const angle = (petal / 5) * Math.PI * 2;
      dot(pen, x + Math.cos(angle) * 2.2, y + Math.sin(angle) * 2.2, 2, INK);
    }
    for (let petal = 0; petal < 5; petal += 1) {
      const angle = (petal / 5) * Math.PI * 2;
      dot(pen, x + Math.cos(angle) * 2.2, y + Math.sin(angle) * 2.2, 1.4, YELLOW);
    }
    dot(pen, x, y, 1.1, GOLD);
  }
}

/** A headstone on a grave. */
export const gravestone: DrawThing = (pen, look) => {
  threadGlow(pen, stuffOf(look), -4, -12, 34);
  turned(pen, 0, -3, -0.045, () => stone(pen, look.sign, look.tones));
  mound(pen, look.tones);
  if (look.thread) flowers(pen);
};
