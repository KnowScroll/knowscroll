import { box, cuts, dot, line, shape, type Spot } from '../../pen/marks.js';
import { chance, mix, ramp } from '../../pen/numbers.js';
import type { Pen } from '../../pen/pen.js';
import { INK, PAPER, WARM } from '../../pen/tones.js';
import { faded, lettered, piece, stuffOf, threadGlow, turned, type Stuff } from '../kit.js';
import type { DrawThing } from '../look.js';

const SLOT = -54;

/** A folded voting paper with a cross on it, 16 wide, its middle at 0,0. */
function ballot(pen: Pen): void {
  const sheet: readonly Spot[] = [
    [-8, -11],
    [8, -11],
    [8, 11],
    [-8, 11],
  ];
  shape(pen, sheet, PAPER, 0.15);
  line(pen, [...sheet, sheet[0]!], INK, 1.1);
  line(
    pen,
    [
      [-3.6, -7],
      [3.6, 0.4],
    ],
    INK,
    1.8,
  );
  line(
    pen,
    [
      [3.6, -7],
      [-3.6, 0.4],
    ],
    INK,
    1.8,
  );
  line(
    pen,
    [
      [-5, 5],
      [5, 5],
    ],
    WARM[2],
    0.8,
  );
}

/** The papers already cast, heaped behind the glass: the heap grows as the box fills. */
function heap(pen: Pen, full: number): void {
  const count = Math.round(full * 34);
  for (let index = 0; index < count; index += 1) {
    const share = index / 34;
    const x = -15 + chance(index + 1) * 30;
    const y = -16 - share * 20 - chance(index + 2) * 3;
    turned(pen, x, y, (chance(index + 3) - 0.5) * 1.5, () => {
      const note: readonly Spot[] = [
        [-6, -3.4],
        [6, -3.4],
        [6, 3.4],
        [-6, 3.4],
      ];
      shape(pen, note, PAPER, 0.15);
      line(pen, [...note, note[0]!], INK, 0.7);
      if (index % 3 === 0) cuts(pen, INK, [[-2.6, -0.4, 5.4, 0.55, 0.2]]);
    });
  }
}

/** The window in front, so that anybody can see whether the box is empty. */
function pane(pen: Pen, full: number): void {
  box(pen, -20, -41, 40, 30, WARM[1], 0.2);
  // The far inside corner: what an empty box shows.
  line(
    pen,
    [
      [-20, -16],
      [-13, -20],
      [13, -20],
      [20, -16],
    ],
    WARM[2],
    1,
  );
  line(
    pen,
    [
      [-13, -20],
      [-13, -41],
    ],
    WARM[2],
    1,
  );
  pen.save();
  pen.beginPath();
  pen.rect(-20, -41, 40, 30);
  pen.clip();
  heap(pen, full);
  pen.restore();
  cuts(pen, PAPER, [
    [-17, -28, 14, 0.9, -1.05],
    [-13, -26, 8, 0.6, -1.05],
  ]);
}

function cabinet(pen: Pen, stuff: Stuff, sign: string, full: number): void {
  const { cut } = stuff;
  // The lid, seen a little from above, with the brass plate of its slot.
  piece(
    pen,
    [
      [-30, -47],
      [30, -47],
      [24, -57],
      [-24, -57],
    ],
    stuff,
    0.2,
  );
  shape(
    pen,
    [
      [-13, -55],
      [13, -55],
      [14, -49.6],
      [-14, -49.6],
    ],
    PAPER,
    0,
  );
  box(pen, -10, -53.4, 20, 2.4, INK, 0);
  box(pen, -30, -47.6, 60, 4, stuff.body, 0.2);
  box(pen, -27, -44, 54, 42, stuff.body, 0.3);
  line(
    pen,
    [
      [-29, -43.6],
      [29, -43.6],
    ],
    cut,
    0.8,
  );
  pane(pen, full);
  box(pen, -29, -4, 58, 4, stuff.body, 0.2);
  // A board on the front says what it is for; with no word it shows a ticked square.
  box(pen, -16, -10.4, 32, 8.4, PAPER, 0.1);
  if (sign !== '') lettered(pen, sign, { x: 0, y: -3.6, width: 29, most: 8 }, INK);
  else
    line(
      pen,
      [
        [-3.4, -6.4],
        [-0.8, -3.8],
        [4.2, -9],
      ],
      INK,
      1.4,
    );
  cuts(pen, cut, [
    [-24, -38, 30, 0.45, Math.PI / 2],
    [24, -36, 26, 0.45, Math.PI / 2],
    [-23, -50.4, 9, 0.5],
    [16, -50.4, 8, 0.5],
  ]);
  for (const x of [-23.5, 23.5]) dot(pen, x, -41, 0.9, cut);
}

/** The voter's hand, coming from the right, with the paper between finger and thumb. */
function hand(pen: Pen): void {
  // The thumb lies behind the paper.
  turned(pen, 6, -5, 0.5, () => box(pen, -5, -2, 12, 4.4, WARM[3], 0.2));
  ballot(pen);
  shape(
    pen,
    [
      [2, -13.6],
      [9, -15],
      [17, -13],
      [20, -5],
      [14, -2],
      [9, -6],
      [3, -7.4],
      [0.4, -9.6],
    ],
    INK,
    0.2,
  );
  turned(pen, 17, -11, -0.62, () => {
    box(pen, 0, -5, 16, 10.6, INK, 0.2);
    box(pen, -0.6, -5.4, 3, 11.4, PAPER, 0.1);
  });
  cuts(pen, WARM[1], [
    [3, -11.4, 9, 0.4, 0.14],
    [6, -8.6, 7, 0.35, 0.3],
  ]);
}

/** The paper on its way into the slot; what has gone through the slot is out of sight. */
function voting(pen: Pen, share: number, time: number): void {
  if (share <= 0.02) return;
  const arrive = ramp(0, 1, share);
  const push = Math.sin(time * 1.6) * 2.4;
  const x = mix(22, -1, arrive);
  const y = mix(-84, -61 + push, arrive);
  faded(pen, share * 1.6, () => {
    pen.save();
    pen.beginPath();
    pen.rect(-60, -120, 120, 120 + SLOT + 1.4);
    pen.clip();
    turned(pen, x, y, 0.06, () => hand(pen));
    pen.restore();
  });
}

/** A ballot box with a glass front and a slot in its lid. */
export const ballotBox: DrawThing = (pen, look) => {
  const stuff = stuffOf(look);
  threadGlow(pen, stuff, 0, -30, 52);
  cabinet(pen, stuff, look.sign, look.is('full'));
  voting(pen, look.is('voting'), look.time);
};
