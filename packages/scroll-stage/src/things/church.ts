import { box, bricks, cuts, dot, ring, shape, type Gouge } from '../pen/marks.js';
import { series } from '../pen/numbers.js';
import type { Pen } from '../pen/pen.js';
import type { Tones } from '../pen/tones.js';
import { halo, type Pane, windows } from './building/lamps.js';
import type { DrawThing } from './look.js';

const PANES: readonly Pane[] = [
  ...[-6, 11, 28].map((x): Pane => ({ x, y: -42, width: 9, height: 26, head: 'pointed' })),
  { x: -35, y: -68, width: 8, height: 18, head: 'pointed' },
];

/** The nave with its steep roof, a buttress between the windows and a cross on the far gable. */
function nave(pen: Pen, tones: Tones): void {
  const { ink, cut, mid } = tones;
  box(pen, -16, -52, 59, 54, ink, 0.4);
  shape(
    pen,
    [
      [-18, -50],
      [-18, -88],
      [34, -88],
      [48, -50],
    ],
    ink,
    0.4,
    5,
  );
  const next = series(21);
  const slateCuts: Gouge[] = [];
  for (let row = 0; row < 7; row += 1)
    for (let x = -14 + next() * 6; x < 30 + row * 2; x += 8 + next() * 7)
      slateCuts.push([x, -83 + row * 4.6, 3 + next() * 5, 0.5, 0.03]);
  cuts(pen, mid, slateCuts);
  cuts(pen, cut, [
    [-16, -51, 62, 0.9],
    [-17, -87.4, 50, 0.6],
  ]);
  // The gable end, with its cross.
  box(pen, 34, -103, 1.8, 16, ink, 0);
  box(pen, 31, -99, 8, 1.8, ink, 0);
  for (const x of [5, 22]) {
    shape(
      pen,
      [
        [x, 2],
        [x, -34],
        [x + 3.4, -26],
        [x + 5, 2],
      ],
      ink,
      0.2,
    );
    cuts(pen, cut, [[x + 0.8, -32, 26, 0.55, 1.6]]);
  }
  shape(
    pen,
    [
      [39, 2],
      [39, -38],
      [42, -38],
      [48, 2],
    ],
    ink,
    0.2,
  );
  cuts(pen, cut, [[40, -36, 36, 0.6, 1.43]]);
  bricks(pen, { x: -12, y: -13, width: 52, height: 12 }, mid, 12, 2);
}

/** What the tower shows the street: the open belfry, the clock and the door. */
function towerFace(pen: Pen, tones: Tones): void {
  const { ink, cut, mid, paper } = tones;
  // The belfry, with slats across its two openings.
  for (const x of [-41, -28]) {
    pen.beginPath();
    pen.moveTo(x, -84);
    pen.lineTo(x, -95);
    pen.quadraticCurveTo(x + 4, -102, x + 8, -95);
    pen.lineTo(x + 8, -84);
    pen.fill(mid);
    for (let slat = 0; slat < 3; slat += 1) box(pen, x, -94 + slat * 3.6, 8, 1.2, ink, 0);
  }
  dot(pen, -31, -37, 6.6, paper);
  ring(pen, -31, -37, 5.2, 0.6, ink);
  box(pen, -31.5, -41, 1, 4.6, ink, 0);
  box(pen, -31, -37.5, 3.4, 1, ink, 0);
  // The door under its arch.
  shape(
    pen,
    [
      [-39, 2],
      [-39, -16],
      [-31, -27],
      [-23, -16],
      [-23, 2],
    ],
    cut,
    0.2,
  );
  shape(
    pen,
    [
      [-37, 2],
      [-37, -15],
      [-31, -23.5],
      [-25, -15],
      [-25, 2],
    ],
    ink,
    0.15,
  );
  cuts(pen, mid, [[-31, -22, 22, 0.6, Math.PI / 2]]);
}

/** The west tower: a clock, the open belfry, battlements and a needle of a spire. */
function tower(pen: Pen, tones: Tones): void {
  const { ink, cut } = tones;
  box(pen, -46, -104, 31, 106, ink, 0.4);
  box(pen, -48, -107, 35, 5, ink, 0.2);
  for (const x of [-48, -38, -28, -18]) box(pen, x, -112, 5, 6, ink, 0.2);
  shape(
    pen,
    [
      [-42, -106],
      [-30.5, -141],
      [-19, -106],
    ],
    ink,
    0.25,
    3,
  );
  box(pen, -31.3, -147, 1.6, 9, ink, 0);
  box(pen, -34, -144, 7, 1.5, ink, 0);
  cuts(pen, cut, [
    [-39, -108, 30, 0.8, -1.3],
    [-46, -103.4, 31, 0.7],
    [-46, -74, 31, 0.8],
    [-46, -45, 31, 0.8],
    [-44, -100, 70, 0.5, Math.PI / 2],
  ]);
  towerFace(pen, tones);
}

export const church: DrawThing = (pen, look) => {
  const { tones } = look;
  const area = { left: -52, top: -150, width: 104, height: 154 };
  halo(pen, look, { x: 8, y: -34, radius: 74 });
  pen.sprite(`church ${tones.ink}`, area, look.detail, (sheet) => {
    nave(sheet, tones);
    tower(sheet, tones);
  });
  windows(pen, look, { name: 'church', area, panes: PANES });
};
