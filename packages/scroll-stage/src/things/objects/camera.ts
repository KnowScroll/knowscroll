import { cuts, dot, line, ring, shape, type Spot } from '../../pen/marks.js';
import { clamp } from '../../pen/numbers.js';
import { INK, PAPER, WARM } from '../../pen/tones.js';
import { sweeps } from '../carve.js';
import { faded, piece, stuffOf, threadGlow } from '../kit.js';
import type { DrawThing } from '../look.js';

/** A rangefinder camera seen from the front, a little to one side; flashing, its lamp goes off. */
export const camera: DrawThing = (pen, look) => {
  const stuff = stuffOf(look);
  const { cut } = stuff;
  const flashing = look.is('flashing');
  threadGlow(pen, stuff, 0, -20, 44);
  // Body with the leather band round it, the top plate with its knobs.
  piece(
    pen,
    [
      [-31, -30],
      [31, -30],
      [32, -2],
      [28, 0],
      [-28, 0],
      [-32, -2],
    ],
    stuff,
    0.2,
  );
  shape(
    pen,
    [
      [-30.6, -26],
      [30.6, -26],
      [31, -6],
      [-31, -6],
    ],
    INK,
    0.1,
  );
  for (let row = 0; row < 4; row += 1)
    for (let column = 0; column < 17; column += 1)
      dot(pen, -28 + column * 3.5 + (row % 2) * 1.6, -23 + row * 5, 0.5, WARM[2]);
  piece(
    pen,
    [
      [-30, -37],
      [-12, -37],
      [-9, -40],
      [13, -40],
      [16, -37],
      [30, -37],
      [31, -30],
      [-31, -30],
    ],
    stuff,
    0.15,
  );
  piece(
    pen,
    [
      [-27, -41],
      [-19, -41],
      [-19, -37],
      [-27, -37],
    ],
    stuff,
    0.1,
  );
  piece(
    pen,
    [
      [20, -40.4],
      [27, -40.4],
      [27, -37],
      [20, -37],
    ],
    stuff,
    0.1,
  );
  for (const x of [-25.4, -23, -20.6])
    line(
      pen,
      [
        [x, -40.4],
        [x, -37.6],
      ],
      cut,
      0.5,
    );
  dot(pen, 23.5, -42, 1.6, INK);
  // The finder window.
  shape(
    pen,
    [
      [-7, -37.6],
      [3, -37.6],
      [3, -32.4],
      [-7, -32.4],
    ],
    PAPER,
    0.1,
  );
  line(
    pen,
    [
      [-7, -37.6],
      [3, -37.6],
      [3, -32.4],
      [-7, -32.4],
      [-7, -37.6],
    ],
    INK,
    0.9,
  );
  // The lens: its barrel in rings, the dark glass with its two lights.
  dot(pen, 2, -16, 15.6, INK);
  ring(pen, 2, -16, 14.2, 1.2, stuff.thread ? stuff.body : cut);
  ring(pen, 2, -16, 10.6, 0.7, cut);
  dot(pen, 2, -16, 8, WARM[3]);
  dot(pen, 2, -16, 5.6, INK);
  sweeps(pen, PAPER, [[[-3.4, -17.6], [-2.4, -21], [1.4, -22.4], 1.8]]);
  dot(pen, 5.4, -12.4, 1.1, PAPER);
  cuts(pen, cut, [
    [-28, -33.8, 14, 0.5],
    [20, -33.6, 8, 0.5],
    [-24, -2.6, 20, 0.45],
  ]);
  // The flash lamp on top, in its little reflector.
  const bowl: readonly Spot[] = [
    [11, -48],
    [22, -48],
    [20, -41.6],
    [13, -41.6],
  ];
  shape(pen, bowl, PAPER, 0.1);
  line(pen, [...bowl, bowl[0]!], INK, 1.1);
  // It fires, dies away and fires again; with time at rest it is at its brightest.
  const age = (look.time * 0.8) % 1;
  faded(pen, flashing, () => {
    const bright = clamp(1 - age * 1.7);
    pen.glow(16.5, -45, 40, [235, 216, 172], 0.3 + 0.6 * bright);
    for (const [dx, dy] of [
      [-1, -0.1],
      [-0.72, -0.7],
      [0, -1],
      [0.72, -0.7],
      [1, -0.1],
    ] as const) {
      const from = 8;
      const to = from + 4 + bright * 8;
      line(
        pen,
        [
          [16.5 + dx * from, -46 + dy * from],
          [16.5 + dx * to, -46 + dy * to],
        ],
        INK,
        1.7,
      );
    }
    dot(pen, 16.5, -45, 2.6 + bright * 1.6, PAPER);
  });
};
