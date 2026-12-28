import { cuts, line, ring, shape, smoke } from '../../pen/marks.js';
import type { Pen } from '../../pen/pen.js';
import { INK, WARM, YELLOW_RGB } from '../../pen/tones.js';
import { cord, faded, piece, round, type Stuff } from '../kit.js';
import type { Look } from '../look.js';
import { tongue } from './flame-tongue.js';

/** An iron range: a firebox behind its barred door, an oven, a hot plate and the pipe going up and away. */
export function iron(pen: Pen, look: Look, stuff: Stuff, lit: number): void {
  const { cut } = stuff;
  piece(
    pen,
    [
      [17, -70],
      [25, -70],
      [25, -46],
      [17, -46],
    ],
    stuff,
    0.15,
  );
  for (const y of [-64, -52])
    line(
      pen,
      [
        [16, y],
        [26, y],
      ],
      cut,
      1,
    );
  for (const side of [-1, 1])
    cord(
      pen,
      [
        [side * 26, -10],
        [side * 31, -5],
        [side * 30, 0],
      ],
      INK,
      4,
    );
  piece(
    pen,
    [
      [-30, -44],
      [30, -44],
      [30, -8],
      [-30, -8],
    ],
    stuff,
    0.2,
  );
  piece(
    pen,
    [
      [-34, -50],
      [34, -50],
      [34, -43],
      [-34, -43],
    ],
    stuff,
    0.2,
  );
  // Firebox door at the left, oven door at the right.
  shape(
    pen,
    [
      [-25, -38],
      [-3, -38],
      [-3, -14],
      [-25, -14],
    ],
    INK,
    0.2,
  );
  faded(pen, lit, () => {
    shape(
      pen,
      [
        [-23, -36],
        [-5, -36],
        [-5, -16],
        [-23, -16],
      ],
      WARM[3],
      0,
    );
    pen.glow(-14, -26, 34, look.thread ? YELLOW_RGB : [235, 216, 172], 0.85);
    for (const [index, x] of [-19, -14, -9].entries()) tongue(pen, x, -17, 15 - Math.abs(index - 1) * 3, look, index);
  });
  for (let bar = 0; bar < 5; bar += 1)
    line(
      pen,
      [
        [-22 + bar * 4, -36],
        [-22 + bar * 4, -16],
      ],
      INK,
      1.5,
    );
  line(
    pen,
    [
      [-25, -38],
      [-3, -38],
      [-3, -14],
      [-25, -14],
      [-25, -38],
    ],
    cut,
    0.9,
  );
  line(
    pen,
    [
      [3, -38],
      [26, -38],
      [26, -14],
      [3, -14],
      [3, -38],
    ],
    cut,
    0.9,
  );
  ring(pen, 14.5, -26, 4.4, 0.7, cut);
  line(
    pen,
    [
      [7, -33],
      [22, -33],
    ],
    cut,
    2,
  );
  line(
    pen,
    [
      [-31, -40],
      [31, -40],
    ],
    cut,
    0.7,
  );
  // A kettle left on the plate.
  round(
    pen,
    [
      [-22, -50],
      [-24, -58],
      [-18, -63],
      [-10, -63],
      [-4, -58],
      [-6, -50],
    ],
    stuff,
  );
  cord(
    pen,
    [
      [-21, -61],
      [-14, -69],
      [-7, -61],
    ],
    INK,
    1.8,
  );
  cord(
    pen,
    [
      [-6, -55],
      [-1, -58],
      [1, -63],
    ],
    INK,
    2.6,
  );
  cuts(pen, cut, [
    [-20, -56, 8, 0.6, -0.5],
    [-29, -46.6, 24, 0.5],
    [6, -46.8, 9, 0.5],
  ]);
  faded(pen, lit, () =>
    smoke(pen, { x: 2, y: -66, puffs: 3, size: 2.2, rise: 8, wind: 3, seed: 9, speed: 0.45 }, look.time, WARM[0], 0.95),
  );
}
