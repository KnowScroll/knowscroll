import { blob, box, cuts, dot, line, ring, type Spot } from '../../pen/marks.js';
import { TAU } from '../../pen/numbers.js';
import type { Pen } from '../../pen/pen.js';
import { INK, PAPER } from '../../pen/tones.js';
import { sweeps } from '../carve.js';
import { cord, faded, piece, round, stuffOf, threadGlow, turned, type Stuff } from '../kit.js';
import type { DrawThing } from '../look.js';

/** The handpiece: a curved grip with the ear and mouth cups turned down. */
function handset(pen: Pen, stuff: Stuff): void {
  round(
    pen,
    [
      [-22, -5],
      [-10, -10],
      [10, -10],
      [22, -5],
      [28, -2],
      [28, 7],
      [17, 7],
      [15, 0],
      [6, -3],
      [-6, -3],
      [-15, 0],
      [-17, 7],
      [-28, 7],
      [-28, -2],
    ],
    stuff,
  );
  for (const x of [-22.6, 22.6])
    line(
      pen,
      [
        [x - 4.4, 4],
        [x + 4.4, 4],
      ],
      stuff.cut,
      0.8,
    );
  sweeps(pen, stuff.thread ? PAPER : stuff.cut, [[[-17, -5], [0, -9.4], [17, -5], 1.2]]);
}

/** A telephone with a dial: the body flaring to the table, the finger wheel, the handset on its cradle. */
function old(pen: Pen, stuff: Stuff, hop: number): void {
  const { cut } = stuff;
  cord(
    pen,
    [
      [-25, -36],
      [-31, -26],
      [-27, -18],
      [-31, -12],
      [-26, -6],
      [-23, -10],
    ],
    INK,
    1.6,
  );
  piece(
    pen,
    [
      [-27, -3],
      [-20, -24],
      [-13, -31],
      [13, -31],
      [20, -24],
      [27, -3],
      [26, 0],
      [-26, 0],
    ],
    stuff,
    0.2,
  );
  for (const x of [-13, 13])
    piece(
      pen,
      [
        [x - 4, -30],
        [x - 2.4, -37],
        [x + 2.4, -37],
        [x + 4, -30],
      ],
      stuff,
      0.1,
    );
  dot(pen, 0, -15, 11.6, stuff.thread ? INK : PAPER);
  dot(pen, 0, -15, 10.4, INK);
  for (let hole = 0; hole < 10; hole += 1) {
    const angle = 0.5 + (hole / 11) * TAU;
    dot(pen, Math.cos(angle) * 7.4, -15 + Math.sin(angle) * 7.4, 1.8, PAPER);
  }
  dot(pen, 0, -15, 3.6, PAPER);
  line(
    pen,
    [
      [6, -10],
      [9.6, -7.6],
    ],
    PAPER,
    1.6,
  );
  cuts(pen, cut, [
    [-23, -4.6, 12, 0.5],
    [12, -4.4, 11, 0.5],
    [-19, -20, 11, 0.6, -0.85],
  ]);
  turned(pen, 0, -41 - Math.abs(hop) * 3, hop * 0.09, () => handset(pen, stuff));
}

/** A phone of our own time, standing on its end: a dark slab with its bright face. */
function mobile(pen: Pen, stuff: Stuff, ringing: number, buzz: number): void {
  turned(pen, buzz * 1.4, 0, -0.04 + buzz * 0.04, () => {
    const slab: readonly Spot[] = [
      [-14, -52],
      [-9, -53],
      [9, -53],
      [14, -52],
      [15, -46],
      [15, -6],
      [14, -1],
      [9, 0],
      [-9, 0],
      [-14, -1],
      [-15, -6],
      [-15, -46],
    ];
    round(pen, slab, stuff);
    box(pen, -11.6, -47, 23.2, 40, stuff.thread ? INK : PAPER, 0.15);
    const mark = stuff.thread ? stuff.body : INK;
    line(
      pen,
      [
        [-3, -50],
        [3, -50],
      ],
      stuff.cut,
      1.2,
    );
    dot(pen, 0, -3.6, 1.4, stuff.cut);
    faded(pen, 1 - ringing, () => {
      cuts(pen, mark, [
        [-7, -39, 14, 1.6],
        [-4.6, -34, 9, 0.8],
      ]);
      for (let index = 0; index < 6; index += 1)
        dot(pen, -6 + (index % 3) * 6, -20 + Math.floor(index / 3) * 6, 1.9, mark);
    });
    faded(pen, ringing, () => {
      // Someone calling: a head and shoulders, and the two buttons to answer or not.
      dot(pen, 0, -35, 4.6, mark);
      blob(
        pen,
        [
          [-8, -22],
          [-5, -29],
          [5, -29],
          [8, -22],
        ],
        mark,
      );
      dot(pen, -5.4, -14, 3.2, mark);
      ring(pen, 5.4, -14, 2.6, 1.2, mark);
    });
  });
}

/** An old dial telephone or a mobile; ringing, it jumps and the ring goes out from it. */
export const telephone: DrawThing = (pen, look) => {
  const stuff = stuffOf(look);
  const ringing = look.is('ringing');
  // The bell goes in bursts; at rest of time it is in one.
  const burst = (look.time * 0.7) % 1 < 0.65 ? 1 : 0;
  const buzz = Math.sin(look.time * 46 + 1.2) * ringing * burst;
  const isOld = look.look !== 'mobile';
  threadGlow(pen, stuff, 0, -26, 42);
  if (isOld) old(pen, stuff, buzz);
  else mobile(pen, stuff, ringing, buzz);
  faded(pen, ringing * (0.45 + 0.55 * burst), () => {
    const y = isOld ? -40 : -36;
    const reach = isOld ? 24 : 19;
    for (const side of [-1, 1])
      for (const step of [0, 6]) {
        const x = side * (reach + step);
        cord(
          pen,
          [
            [x, y - 8 - step * 0.6],
            [x + side * 3.4, y - 1],
            [x, y + 6 + step * 0.6],
          ],
          INK,
          1.8 - step * 0.1,
        );
      }
  });
};
