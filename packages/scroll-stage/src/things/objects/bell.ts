import { blob, cuts, dot, line, shape, type Spot } from '../../pen/marks.js';
import type { Pen } from '../../pen/pen.js';
import { INK, PAPER } from '../../pen/tones.js';
import { sweeps } from '../carve.js';
import { cord, faded, piece, round, stuffOf, threadGlow, turned, type Stuff } from '../kit.js';
import type { DrawThing } from '../look.js';

/** The frame it hangs in: two braced posts on a sill, and the pins the yoke turns on. */
function drawFrame(pen: Pen, { cut, body, thread }: Stuff): void {
  const wood = thread ? INK : body;
  const grain = thread ? PAPER : cut;
  shape(
    pen,
    [
      [-30, 0],
      [-30, -5],
      [30, -5],
      [30, 0],
    ],
    wood,
    0.3,
  );
  for (const side of [-1, 1]) {
    shape(
      pen,
      [
        [side * 24, -4],
        [side * 22.6, -62],
        [side * 28, -62],
        [side * 29.4, -4],
      ],
      wood,
      0.3,
    );
    line(
      pen,
      [
        [side * 25, -24],
        [side * 15, -5],
      ],
      wood,
      3,
    );
    cuts(pen, grain, [
      [side * 26, -10, 34, 0.45, -1.57],
      [side * 25, -52, 8, 0.4, -1.57],
    ]);
    dot(pen, side * 25.4, -60, 2.2, grain);
    dot(pen, side * 25.4, -60, 1, INK);
  }
  cuts(pen, grain, [
    [-26, -2.6, 20, 0.45],
    [4, -2.2, 22, 0.45],
  ]);
}

/** The bell on its wooden headstock, and the clapper that hangs inside and is seen below the lip. */
function drawBell(pen: Pen, stuff: Stuff, clapper: number): void {
  const { cut } = stuff;
  // The clapper swings behind the lip.
  turned(pen, 0, 12, clapper, () => {
    line(
      pen,
      [
        [0, 0],
        [0, 28],
      ],
      INK,
      2.2,
    );
    dot(pen, 0, 30.4, 4, INK);
    dot(pen, -1.2, 29, 0.9, PAPER);
  });
  piece(
    pen,
    [
      [-22, -3.6],
      [22, -3.6],
      [23, 3],
      [-23, 3],
    ],
    stuff,
    0.3,
  );
  for (const x of [-9, 9])
    piece(
      pen,
      [
        [x - 1.6, -4.4],
        [x + 1.6, -4.4],
        [x + 1.6, 10],
        [x - 1.6, 10],
      ],
      stuff,
      0.1,
    );
  cuts(pen, cut, [
    [-18, -0.6, 14, 0.5],
    [6, 0, 12, 0.5],
  ]);
  const outline: readonly Spot[] = [
    [-9, 7],
    [-5, 5],
    [5, 5],
    [9, 7],
    [12, 14],
    [13, 24],
    [15, 31],
    [20, 36],
    [21, 39],
    [10, 40.6],
    [0, 41],
    [-10, 40.6],
    [-21, 39],
    [-20, 36],
    [-15, 31],
    [-13, 24],
    [-12, 14],
  ];
  round(pen, outline, stuff);
  // The mouth: a dark lip with a rim of light.
  blob(
    pen,
    [
      [-20, 38.6],
      [-10, 36.8],
      [10, 36.8],
      [20, 38.6],
      [10, 40.4],
      [-10, 40.4],
    ],
    INK,
  );
  cord(
    pen,
    [
      [-18, 33.8],
      [-8, 35],
      [8, 35],
      [18, 33.8],
    ],
    cut,
    0.8,
  );
  cord(
    pen,
    [
      [-12.4, 16],
      [-4, 17.4],
      [4, 17.4],
      [12.4, 16],
    ],
    cut,
    0.6,
  );
  cord(
    pen,
    [
      [-12.6, 19],
      [-4, 20.4],
      [4, 20.4],
      [12.6, 19],
    ],
    cut,
    0.6,
  );
  sweeps(pen, cut, [
    [[-7.6, 8.6], [-10.6, 20], [-13, 31], 1.7],
    [[-4.4, 9], [-6.6, 14], [-7, 15], 0.7],
    [[8.6, 22], [10.6, 28], [13.4, 31.6], 0.8],
  ]);
}

/** A bell hung in a frame. Ringing, it swings, its clapper swings against it and the sound goes out on both sides. */
export const bell: DrawThing = (pen, look) => {
  const stuff = stuffOf(look);
  const ringing = look.is('ringing');
  threadGlow(pen, stuff, 0, -36, 52);
  const swing = Math.cos(look.time * 6) * 0.42 * ringing;
  drawFrame(pen, stuff);
  turned(pen, 0, -60, swing, () => drawBell(pen, stuff, -swing * 1.6));
  faded(pen, ringing, () => {
    const beat = (look.time * 1.6) % 1;
    for (const side of [-1, 1])
      for (const [step, reach] of [32, 37].entries()) {
        const radius = reach + beat * 3;
        const middle = side > 0 ? 0 : Math.PI;
        pen.beginPath();
        pen.arc(0, -27, radius, middle - 0.34 + step * 0.06, middle + 0.34 - step * 0.06);
        pen.stroke(stuff.thread ? INK : stuff.body, 2 - step * 0.6);
      }
  });
};
