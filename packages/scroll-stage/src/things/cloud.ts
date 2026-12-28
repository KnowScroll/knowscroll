import { cuts } from '../pen/marks.js';
import { clamp, mix, TAU } from '../pen/numbers.js';
import type { Pen } from '../pen/pen.js';
import { INK, PAPER, WARM } from '../pen/tones.js';
import type { DrawThing } from './look.js';

/** A cloud 150 across and 64 high on a flat base: heaped domes. */
function outline(pen: Pen): void {
  pen.beginPath();
  pen.moveTo(-60, -2);
  pen.bezierCurveTo(-78, -3, -80, -27, -60, -29);
  pen.bezierCurveTo(-64, -47, -38, -54, -27, -43);
  pen.bezierCurveTo(-24, -68, 16, -70, 24, -48);
  pen.bezierCurveTo(36, -62, 62, -50, 56, -33);
  pen.bezierCurveTo(78, -34, 82, -6, 60, -3);
  pen.bezierCurveTo(46, 3, 30, -3, 18, -1);
  pen.bezierCurveTo(2, 2, -16, -4, -30, -1);
  pen.bezierCurveTo(-42, 1, -52, 0, -60, -2);
  pen.closePath();
}

/** The curls the engraver cuts into a cloud: each dome gets its own turning lines. */
function curls(pen: Pen, colour: string, width: number): void {
  for (const [x, y, radius, from] of [
    [-55, -17, 10, 2.6],
    [-42, -33, 11, 3.0],
    [-3, -44, 17, 2.9],
    [-1, -43, 9, 3.4],
    [39, -36, 13, 3.6],
    [61, -18, 9, 4.3],
    [13, -19, 12, 3.2],
  ] as const) {
    pen.beginPath();
    pen.arc(x, y, radius, from, from + TAU * 0.36);
    pen.stroke(colour, width);
  }
}

function paint(pen: Pen, dark: boolean): void {
  outline(pen);
  pen.stroke(dark ? WARM[1] : INK, dark ? 1.6 : 2.6);
  pen.fill(dark ? INK : PAPER);
  pen.save();
  outline(pen);
  pen.clip();
  // The shadow along its belly.
  pen.beginPath();
  pen.moveTo(-78, 3);
  pen.quadraticCurveTo(2, -25, 80, 3);
  pen.closePath();
  pen.fill(dark ? WARM[3] : WARM[0]);
  cuts(pen, dark ? WARM[2] : WARM[1], [
    [-66, -7, 46, 1.2, 0],
    [-28, -12, 34, 1, 0],
    [2, -6, 54, 1.3, 0],
    [36, -14, 30, 1, 0],
  ]);
  pen.restore();
  curls(pen, dark ? WARM[1] : WARM[2], 1.3);
}

/** One cloud, `dark` of the way from white to thunderous. */
export function drawCloud(pen: Pen, dark: number, detail: number): void {
  const box = { left: -80, top: -70, width: 162, height: 74 };
  if (dark < 0.999) pen.sprite('cloud white', box, detail, (sheet) => paint(sheet, false));
  if (dark < 0.001) return;
  pen.save();
  pen.fade(dark);
  pen.sprite('cloud dark', box, detail, (sheet) => paint(sheet, true));
  pen.restore();
}

/** Where each cloud of a bank stands. */
const BANK: readonly (readonly [x: number, y: number])[] = [
  [-30, -2],
  [36, -20],
  [-22, -38],
  [44, 2],
  [-52, -18],
];

/** One cloud, or a bank of up to five; white, or dark with weather. */
export const cloud: DrawThing = (pen, look) => {
  const count = clamp(look.count, 1, BANK.length);
  const spread = clamp(count - 1);
  const scale = mix(1, clamp(0.94 / Math.sqrt(count), 0.44, 0.66), spread);
  const shown = BANK.slice(0, Math.ceil(count)).map(([x, y], index) => ({ x, y, index }));
  // The higher ones are further off, so they are drawn first.
  for (const { x, y, index } of shown.sort((one, other) => one.y - other.y)) {
    const drift = Math.sin(look.time * 0.35 + index * 2.4 + look.seed) * 3;
    pen.save();
    pen.translate(x * spread + drift, y * spread);
    pen.scale(scale * clamp(count - index));
    drawCloud(pen, look.is('dark'), look.detail * scale);
    pen.restore();
  }
};
