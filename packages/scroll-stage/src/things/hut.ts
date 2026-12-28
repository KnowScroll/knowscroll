import { box, cuts, dot, ring, shape, smoke, type Gouge } from '../pen/marks.js';
import { series } from '../pen/numbers.js';
import type { Pen } from '../pen/pen.js';
import { type Tones, WARM } from '../pen/tones.js';
import { halo, type Pane, windows } from './building/lamps.js';
import type { DrawThing } from './look.js';

const AREA = { left: -38, top: -60, width: 76, height: 64 };
const PANES: readonly Pane[] = [{ x: 6, y: -26, width: 15, height: 13 }];

/** A cabin of round logs: each log is cut pale along its top, and the ends stick out past the corners. */
function logs(pen: Pen, tones: Tones): void {
  const { ink, cut, mid } = tones;
  box(pen, -26, -32, 52, 34, ink, 0.3);
  const next = series(17);
  for (let row = 0; row < 6; row += 1) {
    const y = -row * 5.6 - 4;
    box(pen, -29, y - 2, 58, 5.2, ink, 0.3);
    cuts(pen, mid, [
      [-26 + next() * 4, y - 1.6, 20 + next() * 6, 0.75, 0.02],
      [2 + next() * 6, y - 1.4, 18 + next() * 6, 0.65, -0.02],
    ]);
    for (const x of [-30, 30]) {
      dot(pen, x, y + 0.4, 3.4, ink);
      ring(pen, x, y + 0.4, 2.3, 0.75, cut);
    }
  }
}

/** The roof of rough shingles, the stovepipe, the plank door and the sill. */
function fittings(pen: Pen, tones: Tones): void {
  const { ink, cut, mid } = tones;
  box(pen, 14, -57, 5, 16, ink, 0.2);
  box(pen, 12.6, -58.4, 7.8, 2.6, ink, 0.1);
  shape(
    pen,
    [
      [-37, -31],
      [-4, -54],
      [3, -54],
      [37, -31],
    ],
    ink,
    0.8,
    11,
  );
  const next = series(31);
  const shingles: Gouge[] = [];
  for (let row = 0; row < 4; row += 1)
    for (let x = -28 + row * 7 + next() * 4; x < 26 - row * 7; x += 7 + next() * 4)
      shingles.push([x, -35 - row * 4.6, 3.5 + next() * 3, 0.55, 0.05]);
  cuts(pen, mid, shingles);
  cuts(pen, cut, [
    [-36, -32, 34, 0.9, -0.6],
    [36, -32, -34, 0.9, 0.6],
  ]);
  box(pen, -20, -27, 15, 29, cut, 0.3);
  box(pen, -18.6, -25.6, 12.2, 27, ink, 0.2);
  cuts(pen, mid, [
    [-14.6, -24, 24, 0.6, Math.PI / 2],
    [-10.4, -24, 24, 0.6, Math.PI / 2],
    [-18, -20, 11, 0.8, 0.02],
    [-18, -5, 11, 0.8, -0.02],
  ]);
  dot(pen, -9, -12, 1, cut);
  box(pen, 4.5, -27.6, 18, 2, cut, 0.2);
  box(pen, 4.5, -13, 18, 2, cut, 0.2);
}

export const hut: DrawThing = (pen, look) => {
  const { tones } = look;
  const lit = look.is('lit');
  halo(pen, look, { x: 10, y: -20, radius: 44 });
  if (lit > 0)
    smoke(pen, { x: 16.5, y: -59, puffs: 5, size: 2.4, rise: 24, wind: 13, seed: 4 }, look.time, WARM[1], lit * 0.85);
  pen.sprite(`hut ${tones.ink}`, AREA, look.detail, (sheet) => {
    logs(sheet, tones);
    fittings(sheet, tones);
  });
  windows(pen, look, { name: 'hut', area: AREA, panes: PANES });
};
