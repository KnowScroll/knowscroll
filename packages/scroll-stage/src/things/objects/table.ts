import { blob, box, cuts, dot, line, shape } from '../../pen/marks.js';
import type { Pen } from '../../pen/pen.js';
import { CREAM, INK, PAPER, type Tones, WARM } from '../../pen/tones.js';
import { sweeps } from '../carve.js';
import { cord, faded } from '../kit.js';
import type { DrawThing } from '../look.js';
import { grain, timber, turnedLeg } from './wood.js';

function drawTable(pen: Pen, tones: Tones): void {
  const { cut } = tones;
  // The far legs, quieter, then the top, its apron with a drawer and the near legs.
  for (const x of [-48, 48])
    line(
      pen,
      [
        [x, -44],
        [x, -3],
      ],
      tones.ink,
      4,
    );
  timber(
    pen,
    [
      [-72, -44],
      [-66, -48],
      [68, -48],
      [74, -44],
    ],
    tones,
  );
  timber(
    pen,
    [
      [-75, -44],
      [75, -44],
      [75, -40],
      [-75, -40],
    ],
    tones,
  );
  timber(
    pen,
    [
      [-66, -40],
      [66, -40],
      [66, -32],
      [-66, -32],
    ],
    tones,
  );
  grain(pen, { x: -72, y: -43.4, length: 140, across: 3 }, cut);
  box(pen, -17, -38.6, 34, 5.4, cut, 0.2);
  box(pen, -16, -38, 32, 4.2, tones.ink, 0.2);
  dot(pen, 0, -36, 1.6, cut);
  cuts(pen, cut, [
    [-62, -33.6, 38, 0.4],
    [24, -33.8, 36, 0.4],
    [-68, -46, 40, 0.5],
    [20, -46.4, 36, 0.5],
  ]);
  for (const x of [-61, 61]) turnedLeg(pen, x, -38, 9, tones);
}

/** A loaf, a jug, plates, a cup and a candlestick on a cloth: a table someone is about to sit down to. */
function drawSupper(pen: Pen, tones: Tones): void {
  const { ink } = tones;
  // The cloth hangs in a point over each end.
  shape(
    pen,
    [
      [-58, -48.6],
      [58, -48.6],
      [60, -44],
      [52, -34],
      [44, -44],
      [-44, -44],
      [-52, -34],
      [-60, -44],
    ],
    PAPER,
    0.3,
  );
  line(
    pen,
    [
      [-58, -48.6],
      [58, -48.6],
      [60, -44],
      [52, -34],
      [44, -44],
      [-44, -44],
      [-52, -34],
      [-60, -44],
      [-58, -48.6],
    ],
    INK,
    0.9,
  );
  cuts(pen, WARM[1], [
    [-52, -46, 9, 0.7, 1.4],
    [52, -46, 9, 0.7, 1.75],
    [-30, -46.4, 24, 0.5],
    [8, -46, 26, 0.5],
  ]);
  // The jug.
  blob(
    pen,
    [
      [-42, -49],
      [-46, -56],
      [-41, -64],
      [-43, -68],
      [-33, -68],
      [-35, -64],
      [-30, -56],
      [-34, -49],
    ],
    ink,
  );
  cord(
    pen,
    [
      [-43.6, -65],
      [-49, -62],
      [-45.6, -56],
    ],
    ink,
    2,
  );
  sweeps(pen, tones.cut, [[[-43, -55], [-42.6, -60], [-39.6, -63], 0.9]]);
  // Two plates edge on, a loaf between them.
  for (const x of [-18, 28]) {
    blob(
      pen,
      [
        [x - 11, -52],
        [x + 11, -52],
        [x + 6, -48.6],
        [x - 6, -48.6],
      ],
      ink,
    );
    line(
      pen,
      [
        [x - 10, -51.6],
        [x + 10, -51.6],
      ],
      PAPER,
      0.7,
    );
  }
  blob(
    pen,
    [
      [-4, -49],
      [-5, -54],
      [1, -59],
      [10, -58],
      [14, -53],
      [12, -49],
    ],
    ink,
  );
  cuts(pen, tones.cut, [
    [-1, -53, 6, 0.7, -1],
    [3.6, -54, 6, 0.7, -1],
    [8.2, -53.4, 5, 0.6, -1],
  ]);
  // A cup and a candlestick with its small flame.
  shape(
    pen,
    [
      [39, -56],
      [47, -56],
      [45.6, -49],
      [40.4, -49],
    ],
    ink,
    0.2,
  );
  cord(
    pen,
    [
      [46.6, -55],
      [50, -53],
      [46, -51],
    ],
    ink,
    1.3,
  );
  line(
    pen,
    [
      [14.6, -49],
      [21.4, -49],
    ],
    ink,
    2.2,
  );
  line(
    pen,
    [
      [18, -49],
      [18, -55],
    ],
    ink,
    2,
  );
  box(pen, 16.6, -65, 2.8, 10, PAPER, 0.1);
  line(
    pen,
    [
      [16.6, -55],
      [16.6, -65],
      [19.4, -65],
      [19.4, -55],
    ],
    INK,
    0.6,
  );
  blob(
    pen,
    [
      [18, -65],
      [15.8, -68.4],
      [18.4, -74],
      [20.4, -68.4],
    ],
    CREAM,
  );
  dot(pen, 18, -67.4, 1, PAPER);
}

/** A farmhouse table, bare, or laid for a meal. */
export const table: DrawThing = (pen, look) => {
  drawTable(pen, look.tones);
  const laid = look.is('laid');
  if (laid > 0.02) {
    pen.save();
    // What is laid comes down onto the table.
    pen.translate(0, -(1 - laid) * 9);
    faded(pen, laid, () => drawSupper(pen, look.tones));
    pen.restore();
  }
};
