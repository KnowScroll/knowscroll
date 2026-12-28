import { cuts, gouge, outline, shape, type Spot } from '../pen/marks.js';
import { chance, series } from '../pen/numbers.js';
import type { Pen } from '../pen/pen.js';
import { PAPER, type Tones } from '../pen/tones.js';
import type { DrawThing, Look } from './look.js';

const BOULDER: readonly Spot[] = [
  [-68, -2],
  [-72, -26],
  [-55, -50],
  [-40, -55],
  [-22, -76],
  [8, -83],
  [34, -72],
  [44, -58],
  [64, -46],
  [73, -20],
  [62, 0],
  [18, 2],
  [-30, 0],
];

/** The planes of the stone: each face is cut in its own direction, and the lit ones more closely. */
function faces(pen: Pen, { paper, cut, mid }: Tones): void {
  const next = series(31);
  const face = (
    colour: string,
    x: number,
    y: number,
    wide: number,
    high: number,
    angle: number,
    many: number,
  ): void => {
    pen.beginPath();
    for (let index = 0; index < many; index += 1) {
      const share = index / many;
      const long = wide * (0.55 + next() * 0.45);
      gouge(pen, x + (next() - 0.5) * 6 - share * high * 0.3, y + share * high, long, 0.9 + next() * 0.6, angle);
    }
    pen.fill(colour);
  };
  face(cut, -20, -73, 30, 26, -0.34, 8);
  face(mid, -52, -46, 28, 34, -0.5, 8);
  face(cut, 14, -76, 24, 22, 0.55, 5);
  face(mid, 26, -46, 34, 38, 0.3, 8);
  face(mid, -22, -28, 36, 22, 0.08, 4);
  // The ridges between the planes catch the light.
  cuts(pen, paper, [
    [-21, -74, 33, 1.1, 1.16],
    [-8, -45, 37, 1, 0.5],
    [-9, -44.5, 30, 0.9, 2.55],
    [10, -80, 27, 0.9, 0.62],
  ]);
}

function boulder(pen: Pen, look: Look): void {
  const { ink } = look.tones;
  pen.sprite(`rock boulder ${ink}`, { left: -78, top: -88, width: 156, height: 94 }, look.detail, (sheet) => {
    outline(sheet, BOULDER, 1.6, 7);
    sheet.fill(ink);
    faces(sheet, look.tones);
  });
}

/** The line along which it splits, from the top to the ground. */
const CLEFT: readonly Spot[] = [
  [6, -92],
  [-2, -66],
  [9, -52],
  [-5, -33],
  [5, -18],
  [-3, 8],
];

/** One half of the split rock, with the fresh pale stone of its broken face. */
function half(pen: Pen, side: -1 | 1, split: number, look: Look): void {
  pen.save();
  pen.translate(side * split * 13, split * 1);
  pen.translate(side * 62, 0);
  pen.rotate(side * split * 0.17);
  pen.translate(-side * 62, 0);
  pen.save();
  pen.beginPath();
  pen.moveTo(side * 120, -110);
  CLEFT.forEach(([x, y]) => pen.lineTo(x, y));
  pen.lineTo(side * 120, 8);
  pen.closePath();
  pen.clip();
  boulder(pen, look);
  pen.restore();
  if (split > 0.02) {
    const width = side * 11 * split;
    shape(
      pen,
      [
        [5, -81],
        [-2, -66],
        [9, -52],
        [-5, -33],
        [5, -18],
        [-2, 0],
        [-2 + width * 0.8, -3],
        [5 + width, -20],
        [-5 + width * 1.2, -34],
        [9 + width * 0.9, -51],
        [-2 + width, -64],
      ],
      PAPER,
      0.5,
      3,
    );
    cuts(pen, look.tones.mid, [
      [3 + width * 0.5, -70, 16, 0.8, 1.9],
      [-1 + width * 0.5, -47, 18, 0.9, 1.3],
      [width * 0.6, -28, 14, 0.8, 1.9],
    ]);
  }
  pen.restore();
}

/** Stones that come away: pebbles at the foot when it splits, and a train of them above it as it drops. */
function pebbles(pen: Pen, spots: readonly (readonly [x: number, y: number, size: number])[], colour: string): void {
  spots.forEach(([x, y, size], index) =>
    shape(
      pen,
      [
        [x - size, y],
        [x - size * 0.4, y - size * (0.9 + chance(index) * 0.4)],
        [x + size * 0.8, y - size * 0.7],
        [x + size, y + size * 0.1],
      ],
      colour,
      0.3,
      index + 2,
    ),
  );
}

function drop(pen: Pen, falling: number, look: Look): void {
  const { ink } = look.tones;
  if (falling < 0.02) return;
  pen.save();
  pen.fade(falling);
  // Streaks of its speed, above it.
  pen.beginPath();
  for (let index = 0; index < 9; index += 1) {
    const x = -44 + index * 11 + chance(index) * 5;
    const tall = 12 + chance(index + 5) * 18;
    const flow = ((look.time * 40 + index * 9) % 14) - 7;
    gouge(pen, x, -62 - falling * 16 - flow, tall, 1.3, -Math.PI / 2 - 0.12);
  }
  pen.fill(ink);
  pebbles(
    pen,
    [
      [-62, -66, 6],
      [52, -84, 7.5],
      [68, -46, 4.5],
    ],
    ink,
  );
  // Its shadow gathers on the ground below.
  cuts(pen, ink, [
    [-48, -1, 96, 2.4],
    [-30, -5, 60, 1.2],
  ]);
  pen.restore();
}

/** A great boulder: still, on its way down, or split in two. */
export const rock: DrawThing = (pen, look) => {
  const falling = look.is('falling');
  const split = look.is('split');
  drop(pen, falling, look);
  pen.save();
  if (falling > 0.001) {
    pen.translate(falling * 4, -falling * 22 - 38);
    pen.rotate(falling * 0.6);
    pen.scale(1 - falling * 0.34);
    pen.translate(0, 38);
  }
  if (split > 0.001) {
    half(pen, -1, split, look);
    half(pen, 1, split, look);
  } else boulder(pen, look);
  pen.restore();
  if (split > 0.02) {
    pebbles(
      pen,
      [
        [-4, 0, 6 * split],
        [8, 1, 4 * split],
        [-78, 0, 4.5],
        [76, 0, 5],
      ],
      look.tones.ink,
    );
  } else if (falling < 0.5) {
    pebbles(
      pen,
      [
        [-76, 0, 5],
        [68, 0, 6.5],
        [78, 1, 3],
      ],
      look.tones.ink,
    );
  }
};
