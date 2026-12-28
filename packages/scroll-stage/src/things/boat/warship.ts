import { box, cuts, dot, line, outline, shape, smoke } from '../../pen/marks.js';
import type { Pen } from '../../pen/pen.js';
import { WARM } from '../../pen/tones.js';
import { paintName } from './name.js';
import { flagstaff, type Ship, type Voyage } from './ship.js';

interface Turret {
  readonly x: number;
  readonly y: number;
  readonly facing: 1 | -1;
  readonly barrel: number;
}

/** A gun turret: a flat armoured house with two long barrels, a little raised. */
function turret(pen: Pen, { x, y, facing, barrel }: Turret, droop: number, colour: string, cut: string): void {
  line(
    pen,
    [
      [x + facing * 6, y - 5.5],
      [x + facing * barrel, y - 8.5 + droop * 9],
    ],
    colour,
    2.1,
  );
  line(
    pen,
    [
      [x + facing * 6, y - 2.8],
      [x + facing * (barrel - 3), y - 4 + droop * 9],
    ],
    colour,
    2.1,
  );
  shape(
    pen,
    [
      [x - facing * 9, y],
      [x - facing * 8, y - 7],
      [x + facing * 4, y - 8],
      [x + facing * 10, y - 3],
      [x + facing * 10, y],
    ],
    colour,
    0.2,
  );
  cuts(pen, cut, [[x - 6, y - 5.6, 11, 0.6, 0.03 * facing]]);
}

function superstructure(pen: Pen, { look, wreck }: Voyage): void {
  const { ink, cut, mid, paper } = look.tones;
  // The tripod mast with its fighting top, which falls when she is wrecked.
  pen.save();
  pen.translate(2, -42);
  pen.rotate(-wreck * 0.85);
  line(
    pen,
    [
      [0, 0],
      [0, -44],
    ],
    ink,
    2.2,
  );
  line(
    pen,
    [
      [-9, 4],
      [-1, -28],
    ],
    ink,
    1.3,
  );
  line(
    pen,
    [
      [9, 4],
      [1, -28],
    ],
    ink,
    1.3,
  );
  box(pen, -6, -32, 12, 6, ink);
  line(
    pen,
    [
      [-10, -40],
      [10, -40],
    ],
    ink,
    1,
  );
  line(
    pen,
    [
      [0, -44],
      [-34, 8],
    ],
    ink,
    0.5,
  );
  cuts(pen, cut, [[-4, -29.4, 8, 0.6]]);
  pen.restore();
  for (const [x, tall] of [
    [-22, 30],
    [-36, 27],
  ] as const) {
    pen.save();
    pen.translate(x, -24);
    pen.rotate(wreck * (x < -30 ? -0.7 : 0.45));
    box(pen, -4.6, -tall, 9.2, tall + 2, ink);
    box(pen, -5.6, -tall - 2, 11.2, 3.4, ink);
    box(pen, -4.6, -tall + 5, 9.2, 2.4, mid, 0);
    cuts(pen, cut, [[-2.6, -tall + 9, tall - 12, 0.7, 1.57]]);
    pen.restore();
  }
  box(pen, -14, -33, 34, 13, ink);
  box(pen, -8, -44, 22, 12, ink);
  box(pen, -4, -51, 14, 8, ink);
  for (let index = 0; index < 5; index += 1) box(pen, -5 + index * 4, -40.5, 2, 2.6, paper, 0);
  for (let index = 0; index < 7; index += 1) dot(pen, -10 + index * 4.6, -27.5, 0.9, paper);
  cuts(pen, cut, [
    [-12, -31.6, 30, 0.7],
    [-6, -43, 18, 0.6],
    [-3, -49.6, 11, 0.6],
  ]);
}

function hull(pen: Pen, { look }: Voyage): void {
  const { ink, cut, mid, paper } = look.tones;
  pen.sprite(
    `boat warship hull ${look.sign} ${look.tones.ink}`,
    { left: -72, top: -36, width: 144, height: 40 },
    look.detail,
    (sheet) => {
      outline(
        sheet,
        [
          [-68, -19],
          [6, -18.5],
          [13, -23.5],
          [50, -24],
          [70, -28],
          [64, -14],
          [68, -4],
          [60, 0],
          [-60, 0],
          [-67, -8],
        ],
        0.25,
        9,
      );
      sheet.fill(ink);
      cuts(sheet, cut, [
        [-65, -15.6, 76, 0.8, 0.008],
        [14, -20.4, 50, 0.8, -0.05],
      ]);
      cuts(sheet, mid, [
        [-64, -5.4, 126, 1.5, 0],
        [-56, -2.4, 110, 0.9, 0],
      ]);
      for (let port = -52; port <= 40; port += 9) dot(sheet, port, -10.6, 0.9, paper);
      // The anchor at the bow.
      line(
        sheet,
        [
          [58, -19],
          [58, -11],
        ],
        paper,
        1.1,
      );
      line(
        sheet,
        [
          [55, -13.5],
          [58, -10.5],
          [61, -13.5],
        ],
        paper,
        1.1,
      );
      paintName(sheet, look.sign, -30, -12.4, 46, paper);
    },
  );
}

export const warship: Ship = {
  draw: (pen, voyage) => {
    const { look, wreck } = voyage;
    const { ink, cut } = look.tones;
    superstructure(pen, voyage);
    turret(pen, { x: 25, y: -30, facing: 1, barrel: 30 }, wreck * 0.6, ink, cut);
    box(pen, 18, -30, 14, 8, ink);
    turret(pen, { x: 39, y: -23.6, facing: 1, barrel: 30 }, wreck, ink, cut);
    turret(pen, { x: -46, y: -18.6, facing: -1, barrel: 22 }, wreck * 0.8, ink, cut);
    hull(pen, voyage);
    flagstaff(pen, -63, -19, 25, look);
  },
  air: (pen, { look, wreck }) => {
    if (wreck > 0.5) return;
    for (const [x, seed] of [
      [-23, 2],
      [-37, 5],
    ] as const) {
      const plume = { x, y: -57, puffs: 6, size: 3.4, rise: 24, wind: -34, seed, speed: 0.13 };
      smoke(pen, plume, look.time, WARM[2], 0.65 * (1 - wreck * 2));
    }
  },
  breakAt: -5,
  fires: [
    { x: -30, y: -22, width: 26, height: 46, seed: 5 },
    { x: 34, y: -24, width: 22, height: 36, seed: 2 },
    { x: 6, y: -50, width: 18, height: 28, seed: 12 },
  ],
};
