import { blob, cuts, dot, line, shape, smoke } from '../../pen/marks.js';
import { clamp } from '../../pen/numbers.js';
import type { Pen } from '../../pen/pen.js';
import { INK, WARM } from '../../pen/tones.js';
import { sweeps } from '../carve.js';
import { cord, faded, turned } from '../kit.js';
import type { Look } from '../look.js';
import { report, shot } from './muzzle.js';

/** A rifle laid over two sandbags, its muzzle to the right. */
export function rifle(pen: Pen, look: Look, firing: number): void {
  const { tones } = look;
  const { ink, cut } = tones;
  const age = shot(look);
  const kick = firing * clamp(1 - age * 3.4);
  for (const [x, y, wide] of [
    [14, -7, 25],
    [21, -18, 19],
  ] as const) {
    blob(
      pen,
      [
        [x - wide, y],
        [x - wide * 0.7, y - 7],
        [x + wide * 0.6, y - 6.4],
        [x + wide, y + 1],
        [x + wide * 0.6, y + 7],
        [x - wide * 0.7, y + 6.6],
      ],
      WARM[1],
    );
    cord(
      pen,
      [
        [x - wide, y],
        [x - wide * 0.7, y - 7],
        [x + wide * 0.6, y - 6.4],
        [x + wide, y + 1],
        [x + wide * 0.6, y + 7],
        [x - wide * 0.7, y + 6.6],
      ],
      INK,
      1.4,
      true,
    );
    cuts(pen, INK, [
      [x - wide * 0.6, y + 1, wide * 0.9, 0.6, 0.06],
      [x + wide * 0.5, y - 3, 7, 0.5, 1.2],
    ]);
  }
  turned(pen, -kick * 5, -kick * 1.4, -0.05 - kick * 0.02, () => {
    // Stock and fore-end in one piece of wood, the steel along the top of it.
    shape(
      pen,
      [
        [-62, -31],
        [-60, -17],
        [-52, -18],
        [-38, -26],
        [-24, -28],
        [-18, -30],
        [40, -31],
        [40, -36],
        [-20, -37],
        [-36, -35],
        [-48, -34],
      ],
      ink,
      0.15,
    );
    shape(
      pen,
      [
        [-20, -37],
        [62, -38],
        [62, -34.6],
        [40, -34],
      ],
      ink,
      0,
    );
    line(
      pen,
      [
        [-6, -39],
        [12, -39],
      ],
      ink,
      3.6,
    );
    cord(
      pen,
      [
        [-9, -38],
        [-12, -43],
        [-8, -44.6],
      ],
      ink,
      2,
    );
    dot(pen, -8, -44.6, 2, ink);
    line(
      pen,
      [
        [57, -38],
        [57, -42.6],
      ],
      ink,
      1.8,
    );
    line(
      pen,
      [
        [-2, -39],
        [-2, -43],
      ],
      ink,
      1.8,
    );
    cord(
      pen,
      [
        [-30, -28],
        [-29, -20],
        [-20, -20],
        [-18, -29],
      ],
      ink,
      1.8,
    );
    line(
      pen,
      [
        [-25, -28],
        [-24, -23],
      ],
      ink,
      1.4,
    );
    shape(
      pen,
      [
        [-6, -30.6],
        [-4, -23],
        [3, -23],
        [3, -30.6],
      ],
      ink,
      0.1,
    );
    for (const x of [22, 38])
      line(
        pen,
        [
          [x, -37],
          [x, -30.6],
        ],
        cut,
        1,
      );
    sweeps(pen, cut, [
      [[-59, -28], [-44, -30.6], [-30, -33], 1.1],
      [[-58, -22], [-52, -23], [-45, -26], 0.6],
      [[-14, -33.4], [6, -33.8], [36, -33.6], 0.55],
    ]);
    line(
      pen,
      [
        [-61, -31],
        [-59.4, -17.6],
      ],
      cut,
      1,
    );
  });
  const muzzle = [61 - kick * 5, -39.4] as const;
  faded(pen, firing, () => {
    smoke(
      pen,
      { x: muzzle[0] - 4, y: muzzle[1] - 3, puffs: 5, size: 3.4, rise: 14, wind: -4, seed: 3, speed: 0.5 },
      look.time,
      WARM[1],
      0.9,
    );
    report(pen, muzzle, age, 0.42, ink);
  });
}
