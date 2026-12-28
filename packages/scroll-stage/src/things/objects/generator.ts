import { cuts, dot, line, ring, shape, smoke } from '../../pen/marks.js';
import { TAU } from '../../pen/numbers.js';
import { INK, PAPER, WARM } from '../../pen/tones.js';
import { cord, faded, piece, round, stuffOf, turned } from '../kit.js';
import type { DrawThing } from '../look.js';

/** A petrol generator in its tube frame: engine with flywheel, tank on top, the alternator and its lamp. */
export const generator: DrawThing = (pen, look) => {
  const stuff = stuffOf(look);
  const { cut } = stuff;
  const running = look.is('running');
  // Running, the whole set shakes on its feet.
  const shake = Math.sin(look.time * 41) * 0.7 * running;
  // The frame.
  line(
    pen,
    [
      [-42, -2],
      [-42, -56],
      [-36, -60],
      [36, -60],
      [42, -56],
      [42, -2],
    ],
    INK,
    3.4,
  );
  line(
    pen,
    [
      [-45, -2],
      [45, -2],
    ],
    INK,
    3.4,
  );
  for (const x of [-36, 36])
    piece(
      pen,
      [
        [x - 5, -2],
        [x + 5, -2],
        [x + 3, 0],
        [x - 3, 0],
      ],
      stuff,
      0.1,
    );
  turned(pen, shake, shake * 0.4, 0, () => {
    // Tank and its cap.
    round(
      pen,
      [
        [-30, -40],
        [-32, -50],
        [-24, -56],
        [24, -56],
        [32, -50],
        [30, -40],
      ],
      stuff,
    );
    piece(
      pen,
      [
        [8, -59],
        [18, -59],
        [18, -55],
        [8, -55],
      ],
      stuff,
      0.1,
    );
    cuts(pen, cut, [[-26, -51.6, 30, 0.8]]);
    // Engine block with its cooling fins, and the flywheel on its side.
    piece(
      pen,
      [
        [-36, -38],
        [2, -38],
        [2, -6],
        [-36, -6],
      ],
      stuff,
      0.2,
    );
    for (let fin = 0; fin < 6; fin += 1)
      line(
        pen,
        [
          [-35, -35 + fin * 3.4],
          [-28, -35 + fin * 3.4],
        ],
        cut,
        1.1,
      );
    const turn = look.time * 11 * running + 0.4;
    dot(pen, -13, -21, 14, INK);
    ring(pen, -13, -21, 11.4, 1, cut);
    for (let spoke = 0; spoke < 5; spoke += 1) {
      const angle = turn + (spoke / 5) * TAU;
      line(
        pen,
        [
          [-13, -21],
          [-13 + Math.cos(angle) * 9.6, -21 + Math.sin(angle) * 9.6],
        ],
        cut,
        2,
      );
    }
    dot(pen, -13, -21, 3, INK);
    dot(pen, -13, -21, 1.2, PAPER);
    // The alternator and the plate with its sockets and lamp.
    piece(
      pen,
      [
        [6, -36],
        [36, -36],
        [36, -8],
        [6, -8],
      ],
      stuff,
      0.2,
    );
    shape(
      pen,
      [
        [11, -31],
        [31, -31],
        [31, -14],
        [11, -14],
      ],
      PAPER,
      0.15,
    );
    line(
      pen,
      [
        [11, -31],
        [31, -31],
        [31, -14],
        [11, -14],
        [11, -31],
      ],
      INK,
      0.9,
    );
    for (const x of [16, 26]) {
      ring(pen, x, -19, 2.8, 0.8, INK);
      dot(pen, x - 1, -19, 0.6, INK);
      dot(pen, x + 1, -19, 0.6, INK);
    }
    dot(pen, 21, -26.4, 2.8, INK);
    faded(pen, running, () => {
      pen.glow(21, -26.4, 12, [235, 216, 172], 0.95);
      dot(pen, 21, -26.4, 2, PAPER);
    });
    line(
      pen,
      [
        [2, -22],
        [6, -22],
      ],
      INK,
      5,
    );
  });
  // A cable off to what it feeds, and the exhaust.
  cord(
    pen,
    [
      [26, -19],
      [34, -5],
      [44, -8],
      [46, -1],
    ],
    INK,
    1.8,
  );
  line(
    pen,
    [
      [-36, -12],
      [-46, -12],
      [-46, -18],
    ],
    INK,
    3.4,
  );
  faded(pen, running, () => {
    smoke(
      pen,
      { x: -46, y: -22, puffs: 5, size: 3.6, rise: 24, wind: -8, seed: 2, speed: 0.6 },
      look.time,
      WARM[1],
      0.9,
    );
    for (const side of [-1, 1])
      for (const step of [0, 4])
        cord(
          pen,
          [
            [side * (47 + step), -40 - step],
            [side * (49.6 + step), -33],
            [side * (47 + step), -26 + step],
          ],
          INK,
          1.3,
        );
  });
};
