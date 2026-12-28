import { cuts, dot, line, smoke } from '../../pen/marks.js';
import type { Pen } from '../../pen/pen.js';
import { INK, PAPER, WARM, YELLOW_RGB } from '../../pen/tones.js';
import { sweeps } from '../carve.js';
import { cord, faded, piece, round, type Stuff } from '../kit.js';
import type { Look } from '../look.js';
import { tongue } from './flame-tongue.js';

/** A camp stove: a brass tank on splayed legs, the burner, the pan support and a pan on it. */
export function camp(pen: Pen, look: Look, stuff: Stuff, lit: number): void {
  const { cut } = stuff;
  for (const side of [-1, 1]) {
    cord(
      pen,
      [
        [side * 14, -16],
        [side * 24, -10],
        [side * 28, 0],
      ],
      INK,
      3,
    );
    line(
      pen,
      [
        [side * 12, -30],
        [side * 22, -41],
        [side * 22, -45],
      ],
      INK,
      2.2,
    );
  }
  round(
    pen,
    [
      [-20, -12],
      [-18, -22],
      [0, -25],
      [18, -22],
      [20, -12],
      [12, -6],
      [-12, -6],
    ],
    stuff,
  );
  line(
    pen,
    [
      [-19, -14],
      [19, -14],
    ],
    cut,
    0.8,
  );
  dot(pen, -9, -24, 2.6, INK);
  // The pump.
  line(
    pen,
    [
      [19, -16],
      [31, -19],
    ],
    INK,
    2.4,
  );
  dot(pen, 32, -19.2, 2.8, INK);
  piece(
    pen,
    [
      [-4, -33],
      [4, -33],
      [3, -24],
      [-3, -24],
    ],
    stuff,
    0.1,
  );
  piece(
    pen,
    [
      [-9, -37],
      [9, -37],
      [7, -32],
      [-7, -32],
    ],
    stuff,
    0.15,
  );
  faded(pen, lit, () => {
    pen.glow(0, -40, 34, look.thread ? YELLOW_RGB : [235, 216, 172], 0.7);
    for (const [index, x] of [-8, -3, 3, 8].entries()) tongue(pen, x, -37, 8, look, index);
  });
  // The pan, with its long handle and a lid.
  piece(
    pen,
    [
      [-23, -59],
      [23, -59],
      [20, -45],
      [-20, -45],
    ],
    stuff,
    0.2,
  );
  line(
    pen,
    [
      [22, -55],
      [36, -59],
    ],
    INK,
    3.2,
  );
  round(
    pen,
    [
      [-23, -59],
      [-12, -63.6],
      [0, -65],
      [12, -63.6],
      [23, -59],
      [0, -58],
    ],
    stuff,
  );
  dot(pen, 0, -66.6, 2.6, INK);
  cuts(pen, cut, [
    [-19, -55.4, 16, 0.6],
    [-14, -11, 20, 0.45],
  ]);
  sweeps(pen, stuff.thread ? PAPER : cut, [[[-15, -16], [-12, -21], [-4, -23], 0.9]]);
  faded(pen, lit, () =>
    smoke(
      pen,
      { x: -20, y: -62, puffs: 4, size: 2.4, rise: 16, wind: -5, seed: 4, speed: 0.35 },
      look.time,
      WARM[0],
      0.9,
    ),
  );
}
