import { box, blob, cuts, dot, shape, type Gouge, type Spot } from '../../pen/marks.js';
import type { Pen } from '../../pen/pen.js';
import type { Tones } from '../../pen/tones.js';
import { column, steps } from './masonry.js';

/** A rail of little stone posts along the top of a wall. */
function balustrade(pen: Pen, from: number, to: number, y: number, tones: Tones): void {
  for (let x = from + 1; x < to - 2; x += 5) box(pen, x, y - 6, 2.2, 7, tones.ink, 0.1);
  box(pen, from, y - 8, to - from, 2.6, tones.ink, 0.15);
  cuts(pen, tones.cut, [
    [from + 1, y - 7.4, to - from - 2, 0.5],
    [from, y + 2.4, to - from, 0.9],
  ]);
}

/** The door of a great house: two leaves under a round arch. */
function greatDoor(pen: Pen, tones: Tones, width: number, height: number, foot: number): void {
  const arch = (half: number, top: number): readonly Spot[] => [
    [-half, foot],
    [-half, top + half * 0.7],
    [-half * 0.6, top + half * 0.15],
    [0, top],
    [half * 0.6, top + half * 0.15],
    [half, top + half * 0.7],
    [half, foot],
  ];
  shape(pen, arch(width / 2 + 3, foot - height - 3), tones.cut, 0.2);
  shape(pen, arch(width / 2, foot - height), tones.ink, 0.15);
  cuts(pen, tones.mid, [[0, foot - height + 2, height - 3, 0.8, Math.PI / 2]]);
  dot(pen, -2.4, foot - height * 0.4, 1, tones.cut);
  dot(pen, 2.4, foot - height * 0.4, 1, tones.cut);
}

/** A tall roof that bends in, as on a French pavilion. */
function mansard(pen: Pen, x: number, half: number, eave: number, top: number, tones: Tones): void {
  blob(
    pen,
    [
      [x - half - 1, eave],
      [x - half * 0.82, eave + (top - eave) * 0.6],
      [x - half * 0.45, top],
      [x, top - 1],
      [x + half * 0.45, top],
      [x + half * 0.82, eave + (top - eave) * 0.6],
      [x + half + 1, eave],
    ],
    tones.ink,
  );
  box(pen, x - half * 0.6, top - 3, half * 1.2, 3.4, tones.ink, 0.2);
  cuts(pen, tones.cut, [
    [x - half + 2, eave - 0.8, half * 2 - 4, 0.6],
    [x - half * 0.72, eave - 3, Math.abs(top - eave) * 0.66, 0.8, -1.25],
    [x - half * 0.5, top - 2.2, half, 0.5],
  ]);
  dot(pen, x, eave + (top - eave) * 0.48, 2.6, tones.cut);
}

/** A palace: a tall middle under a square dome, two long wings and a pavilion at each end. */
export function royal(pen: Pen, tones: Tones): void {
  const { ink, cut } = tones;
  box(pen, -101, -62, 202, 64, ink, 0.35);
  balustrade(pen, -101, -38, -62, tones);
  balustrade(pen, 38, 101, -62, tones);
  for (const side of [-1, 1]) {
    box(pen, side * 112 - 13, -78, 26, 80, ink, 0.35);
    mansard(pen, side * 112, 13, -76, -108, tones);
    cuts(pen, cut, [
      [side * 112 - 14, -74, 28, 1],
      [side * 112 - 13, -44, 26, 0.8],
    ]);
  }
  box(pen, -37, -90, 74, 92, ink, 0.35);
  mansard(pen, 0, 35, -90, -114, tones);
  const sills: Gouge[] = [-100, -37, 40].map((x) => [x, -36, 62, 0.8]);
  cuts(pen, cut, [...sills, [-39, -88, 78, 1.2], [-36, -61, 72, 0.8], [-36, -48, 72, 0.8]]);
  for (const x of [-37, -13, 13, 37]) column(pen, { x, top: -44, bottom: -9, width: 4 }, tones);
  greatDoor(pen, tones, 17, 33, -8);
  steps(pen, 0, 40, 3, tones);
}

/** A house of parliament: a great dome on a ring of columns, between two long halls. */
export function parliament(pen: Pen, tones: Tones): void {
  const { ink, cut, mid } = tones;
  box(pen, -123, -54, 246, 56, ink, 0.35);
  balustrade(pen, -123, -50, -54, tones);
  balustrade(pen, 50, 123, -54, tones);
  box(pen, -50, -64, 100, 66, ink, 0.3);
  box(pen, -31, -92, 62, 30, ink, 0.3);
  box(pen, -35, -95, 70, 5, ink, 0.2);
  blob(
    pen,
    [
      [-31, -93],
      [-28, -107],
      [-17, -118],
      [0, -122],
      [17, -118],
      [28, -107],
      [31, -93],
    ],
    ink,
  );
  box(pen, -8, -132, 16, 11, ink, 0.2);
  shape(
    pen,
    [
      [-10, -131],
      [0, -139],
      [10, -131],
    ],
    ink,
    0.2,
  );
  for (const x of [-4.4, 2]) box(pen, x, -129, 2.4, 6, cut, 0);
  cuts(pen, cut, [
    [-33, -93, 66, 0.9],
    [-30, -64, 60, 0.9],
    [-50, -61, 100, 1.1],
    [-25, -104, 22, 1.1, -0.95],
    [-14, -100, 22, 0.8, -1.3],
    [0, -98, 22, 0.6, -Math.PI / 2],
    [14, -100, 22, 0.7, -1.85],
    [25, -104, 22, 0.8, -2.2],
  ]);
  for (const x of [-28, -11.5, 5, 21.5, 28]) column(pen, { x, top: -87, bottom: -66, width: 3.6 }, tones);
  cuts(pen, mid, [
    [-121, -28, 68, 0.8],
    [53, -28, 68, 0.8],
  ]);
  for (const x of [-48, -16, 16, 48]) column(pen, { x, top: -46, bottom: -9, width: 4.4 }, tones);
  greatDoor(pen, tones, 17, 32, -8);
  steps(pen, 0, 62, 3, tones);
}

/** A pair of scales, the mark of a court. */
function scales(pen: Pen, x: number, y: number, colour: string): void {
  box(pen, x - 1, y - 12, 2, 16, colour, 0);
  box(pen, x - 13, y - 10, 26, 1.8, colour, 0);
  box(pen, x - 6, y + 3, 12, 2, colour, 0);
  dot(pen, x, y - 12.6, 2, colour);
  for (const side of [-1, 1]) {
    const at = x + side * 12;
    pen.beginPath();
    pen.moveTo(at - 5, y - 1);
    pen.lineTo(at, y - 9.4);
    pen.lineTo(at + 5, y - 1);
    pen.stroke(colour, 0.7);
    pen.beginPath();
    pen.arc(at, y - 1.6, 5.4, 0, Math.PI);
    pen.fill(colour);
  }
}

/** A court: a temple front on six columns, scales in its gable, and a plain wing on each side. */
export function courthouse(pen: Pen, tones: Tones): void {
  const { ink, cut, paper } = tones;
  for (const side of [-1, 1]) {
    box(pen, side * 90 - 22, -58, 44, 60, ink, 0.35);
    box(pen, side * 90 - 24, -62, 48, 5, ink, 0.2);
    cuts(pen, cut, [
      [side * 90 - 22, -57.4, 44, 0.9],
      [side * 90 - 21, -30, 42, 0.6],
    ]);
  }
  box(pen, -66, -88, 132, 90, ink, 0.35);
  shape(
    pen,
    [
      [-71, -87],
      [0, -119],
      [71, -87],
    ],
    ink,
    0.3,
    6,
  );
  cuts(pen, cut, [
    [-62, -89, 62, 1.3, -0.425],
    [62, -89, -62, 1.3, 0.425],
    [-70, -87.4, 140, 1.2],
    [-66, -73, 132, 1],
  ]);
  scales(pen, 0, -94, paper);
  for (const x of [-56, -33.6, -11.2, 11.2, 33.6, 56]) column(pen, { x, top: -69, bottom: -13, width: 7 }, tones);
  greatDoor(pen, tones, 11, 34, -12);
  steps(pen, 0, 130, 4, tones);
}
