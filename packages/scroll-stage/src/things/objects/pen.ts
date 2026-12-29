import { blob, cuts, dot, line, shape } from '../../pen/marks.js';
import type { Pen } from '../../pen/pen.js';
import { INK, PAPER, WARM } from '../../pen/tones.js';
import { sweeps } from '../carve.js';
import { cord, faded, piece, stuffOf, threadGlow, turned, type Stuff } from '../kit.js';
import type { DrawThing, Look } from '../look.js';

/** A goose quill, its nib at 0,0 and its feather running away to the left. */
function drawQuill(pen: Pen, stuff: Stuff): void {
  const { cut } = stuff;
  // The vane is split here and there where the barbs have parted.
  blob(
    pen,
    [
      [-22, -1.4],
      [-36, -7.6],
      [-52, -10.4],
      [-66, -10],
      [-78, -5.4],
      [-81, -1.6],
      [-74, -1],
      [-72, 1.6],
      [-62, 5.6],
      [-59, 2.4],
      [-53, 6.6],
      [-40, 6],
      [-28, 3],
    ],
    stuff.thread ? stuff.body : PAPER,
  );
  line(
    pen,
    [
      [-22, -1.4],
      [-36, -7.6],
      [-52, -10.4],
      [-66, -10],
      [-78, -5.4],
      [-81, -1.6],
      [-74, -1],
      [-72, 1.6],
      [-62, 5.6],
      [-59, 2.4],
      [-53, 6.6],
      [-40, 6],
      [-28, 3],
      [-22, 1],
    ],
    INK,
    1.1,
  );
  for (let barb = 0; barb < 9; barb += 1) {
    const x = -30 - barb * 5.2;
    cord(
      pen,
      [
        [x, -0.4],
        [x - 4, -4],
        [x - 8, -7.4 + barb * 0.3],
      ],
      INK,
      0.6,
    );
    if (barb < 7)
      cord(
        pen,
        [
          [x - 2, 0.2],
          [x - 6, 2.6],
          [x - 10, 4.4 - barb * 0.2],
        ],
        INK,
        0.6,
      );
  }
  cord(
    pen,
    [
      [-6, -0.2],
      [-30, -0.6],
      [-55, -1.4],
      [-79, -2.6],
    ],
    INK,
    1.9,
  );
  piece(
    pen,
    [
      [0, 0.3],
      [-9, -2.1],
      [-24, -1.3],
      [-24, 1],
      [-9, 2.3],
    ],
    stuff,
    0.15,
  );
  line(
    pen,
    [
      [-0.6, 0.3],
      [-6, 0.1],
    ],
    cut,
    0.6,
  );
  dot(pen, -6.4, 0.1, 0.8, cut);
}

/** A steel nib in a wooden holder. */
function drawDip(pen: Pen, stuff: Stuff): void {
  const { cut } = stuff;
  piece(
    pen,
    [
      [-22, -2.8],
      [-50, -4],
      [-80, -2.2],
      [-86, 0],
      [-80, 2.2],
      [-50, 4],
      [-22, 2.8],
    ],
    stuff,
    0.3,
  );
  piece(
    pen,
    [
      [-16, -3.4],
      [-27, -3.8],
      [-27, 3.8],
      [-16, 3.4],
    ],
    stuff,
    0.1,
  );
  shape(
    pen,
    [
      [0, 0.2],
      [-6, -1.8],
      [-12, -3.4],
      [-17, -2.6],
      [-17, 2.6],
      [-12, 3.4],
      [-6, 2],
    ],
    INK,
    0.2,
  );
  line(
    pen,
    [
      [-1, 0.2],
      [-9, 0.1],
    ],
    stuff.thread ? PAPER : cut,
    0.7,
  );
  dot(pen, -9.8, 0.1, 1, stuff.thread ? PAPER : cut);
  sweeps(pen, stuff.thread ? PAPER : cut, [[[-34, -1.4], [-52, -1.9], [-74, -0.8], 0.8]]);
}

/** A steel ballpoint: the nib cone, a knurled grip, the barrel with its clip and the button at the end. */
function drawClick(pen: Pen, stuff: Stuff): void {
  const { cut } = stuff;
  piece(
    pen,
    [
      [0, -0.2],
      [-9, -3.2],
      [-9, 3.2],
      [0, 0.6],
    ],
    stuff,
    0.1,
  );
  piece(
    pen,
    [
      [-9, -4.6],
      [-26, -4.8],
      [-26, 4.8],
      [-9, 4.6],
    ],
    stuff,
    0.15,
  );
  cuts(
    pen,
    cut,
    [-23, -20, -17, -14].map((x) => [x, -4.2, 8.4, 0.5, Math.PI / 2 - 0.3] as const),
  );
  piece(
    pen,
    [
      [-26, -5.4],
      [-70, -5],
      [-72, -3.4],
      [-72, 3.4],
      [-70, 5],
      [-26, 5.4],
    ],
    stuff,
    0.2,
  );
  piece(
    pen,
    [
      [-72, -2.4],
      [-79, -2.2],
      [-79, 2.2],
      [-72, 2.4],
    ],
    stuff,
    0.1,
  );
  line(
    pen,
    [
      [-30, -5],
      [-30, 5],
    ],
    cut,
    0.8,
  );
  // The clip, held off the barrel.
  shape(
    pen,
    [
      [-70, -5],
      [-70, -9],
      [-42, -8.4],
      [-40, -6.4],
      [-64, -6.6],
      [-65, -5],
    ],
    stuff.thread ? stuff.body : INK,
    0.1,
  );
  line(
    pen,
    [
      [-70, -5],
      [-70, -9],
      [-42, -8.4],
      [-40, -6.4],
      [-64, -6.6],
    ],
    INK,
    0.8,
  );
  sweeps(pen, stuff.thread ? PAPER : cut, [
    [[-68, -2.4], [-48, -3], [-30, -2.8], 0.9],
    [[-66, 3], [-48, 3.4], [-34, 3.2], 0.45],
  ]);
}

/** Writing, the pen leans to its work and moves to and fro, and the line it has written lies behind the nib. */
function drawAtWork(pen: Pen, look: Look, stuff: Stuff, writing: number): void {
  const scratch = Math.sin(look.time * 9) * writing;
  const nibX = 26 + 14 * writing + Math.sin(look.time * 1.6) * 5 * writing;
  faded(pen, writing, () => {
    const spots = Array.from({ length: 22 }, (_, step) => {
      const x = -34 + (step / 21) * (nibX + 34);
      return [x, -1.6 + (step % 4 === 1 ? -2.6 : step % 2 === 0 ? 0.6 : -0.8)] as const;
    });
    cord(pen, spots, stuff.thread ? INK : WARM[2], 1.1);
  });
  const lift = 5.6 * (1 - writing);
  turned(
    pen,
    mixAcross(writing, nibX) + scratch * 0.8,
    -1.4 - lift + scratch * 0.3,
    0.2 * writing + scratch * 0.008,
    () => {
      if (look.look === 'click') drawClick(pen, stuff);
      else if (look.look === 'dip') drawDip(pen, stuff);
      else drawQuill(pen, stuff);
    },
  );
}

/** At rest the whole pen is centred; at work its nib is where the writing is. */
const mixAcross = (writing: number, nibX: number): number => 40 + (nibX - 40) * writing;

/** A quill, a steel nib or a ballpoint, lying still or writing. */
export const writingPen: DrawThing = (pen, look) => {
  const stuff = stuffOf(look);
  threadGlow(pen, stuff, 0, -8, 50);
  drawAtWork(pen, look, stuff, look.is('writing'));
};
