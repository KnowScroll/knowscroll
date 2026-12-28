import { blob, cuts, dot, line, ring, shape, smoke } from '../../pen/marks.js';
import type { Pen } from '../../pen/pen.js';
import { CREAM, INK, PAPER, WARM, YELLOW, YELLOW_LIGHT, YELLOW_RGB } from '../../pen/tones.js';
import { sweeps } from '../carve.js';
import { cord, faded, piece, round, stuffOf, threadGlow, type Stuff } from '../kit.js';
import type { DrawThing, Look } from '../look.js';

/** A tongue of fire from its root, flickering. */
function tongue(pen: Pen, x: number, y: number, size: number, look: Look, seed: number): void {
  const flicker = Math.sin(look.time * 9 + seed * 2.3) * 0.14 + Math.sin(look.time * 5.3 + seed) * 0.1;
  const lean = Math.sin(look.time * 4 + seed * 1.7) * size * 0.14;
  const high = size * (1 + flicker);
  blob(
    pen,
    [
      [x - size * 0.3, y],
      [x - size * 0.24, y - high * 0.45],
      [x + lean, y - high],
      [x + size * 0.22, y - high * 0.42],
      [x + size * 0.3, y],
    ],
    look.thread ? YELLOW : CREAM,
  );
  blob(
    pen,
    [
      [x - size * 0.14, y],
      [x - size * 0.08, y - high * 0.3],
      [x + lean * 0.5, y - high * 0.55],
      [x + size * 0.12, y - high * 0.26],
      [x + size * 0.14, y],
    ],
    look.thread ? YELLOW_LIGHT : PAPER,
  );
}

/** A camp stove: a brass tank on splayed legs, the burner, the pan support and a pan on it. */
function camp(pen: Pen, look: Look, stuff: Stuff, lit: number): void {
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

/** An iron range: a firebox behind its barred door, an oven, a hot plate and the pipe going up and away. */
function iron(pen: Pen, look: Look, stuff: Stuff, lit: number): void {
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

/** A stove, camping or iron, cold or with its fire going. */
export const stove: DrawThing = (pen, look) => {
  const stuff = stuffOf(look);
  const lit = look.is('lit');
  threadGlow(pen, stuff, 0, -30, 48);
  if (look.look === 'iron') iron(pen, look, stuff, lit);
  else camp(pen, look, stuff, lit);
};
