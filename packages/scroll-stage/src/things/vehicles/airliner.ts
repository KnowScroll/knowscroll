import { blob, dot, line, shape, type Spot } from '../../pen/marks.js';
import type { Pen } from '../../pen/pen.js';
import { PAPER, YELLOW } from '../../pen/tones.js';
import type { Look } from '../look.js';
import { tyre } from './tyre.js';
import { segment } from '../segment.js';

/** A round nose to the right, a long tube, the tail drawn up to the fin. */
const FUSELAGE: readonly Spot[] = [
  [-78, -36],
  [-60, -37],
  [-40, -39],
  [58, -39],
  [72, -36],
  [82, -29],
  [80, -23],
  [70, -19],
  [20, -18],
  [-36, -19],
  [-60, -26],
  [-78, -32],
];

/** Gear let down when it stands. */
function gear(pen: Pen, down: number, look: Look): void {
  if (down < 0.02) return;
  for (const [x, size] of [
    [-6, 5.4],
    [6, 5.4],
    [62, 4.6],
  ] as const) {
    segment(pen, [x, -22], [x, -22 + 17 * down], look.tones.ink, 2.2);
    tyre(pen, { x, y: -22 + (22 - size) * down, radius: size, turn: 0 }, look.tones);
  }
}

/** The vapour it draws behind it, high up: two long white streaks that widen and break. */
function trails(pen: Pen, amount: number, { time, tones }: Look): void {
  if (amount < 0.02) return;
  pen.save();
  pen.fade(amount);
  for (const [from, y] of [
    [-10, -12],
    [-34, -9],
  ] as const) {
    const end = from - 52;
    const wave = Math.sin(time * 2 + y) * 1.2;
    pen.beginPath();
    pen.moveTo(from, y - 0.6);
    pen.quadraticCurveTo(from - 24, y - 1.6 + wave, end, y - 2.8);
    pen.lineTo(end + 5, y);
    pen.lineTo(end - 1, y + 3);
    pen.quadraticCurveTo(from - 24, y + 2 + wave, from, y + 0.6);
    pen.closePath();
    pen.stroke(tones.mid, 1.4);
    pen.fill(PAPER);
  }
  pen.restore();
}

function engine(pen: Pen, x: number, y: number, { tones }: Look): void {
  blob(
    pen,
    [
      [x - 11, y - 4],
      [x + 8, y - 5],
      [x + 11, y],
      [x + 8, y + 5],
      [x - 8, y + 4],
    ],
    tones.paper,
  );
  pen.stroke(tones.ink, 1.5);
  blob(
    pen,
    [
      [x + 7, y - 4],
      [x + 10, y],
      [x + 7, y + 4],
      [x + 5, y],
    ],
    tones.ink,
  );
}

function farSide(pen: Pen, look: Look): void {
  const { ink, paper, mid } = look.tones;
  // The far wing, seen beyond the body.
  shape(
    pen,
    [
      [14, -34],
      [-20, -50],
      [-28, -50],
      [-8, -34],
    ],
    mid,
    0,
  );
  shape(
    pen,
    [
      [-58, -36],
      [-76, -60],
      [-66, -63],
      [-42, -38],
    ],
    ink,
    0.2,
  );
  segment(pen, [-68, -57], [-55, -41], look.thread ? YELLOW : paper, 2.4);
}

function fuselage(pen: Pen, look: Look): void {
  const { ink, paper, mid } = look.tones;
  blob(pen, FUSELAGE, paper);
  pen.stroke(ink, 1.8);
  line(
    pen,
    [
      [-58, -28],
      [20, -25],
      [78, -27],
    ],
    look.thread ? YELLOW : ink,
    2.6,
  );
  for (let window = 0; window < 17; window += 1) dot(pen, -40 + window * 5.6, -32.6, 1.5, ink);
  blob(
    pen,
    [
      [64, -36.4],
      [72, -34.6],
      [76, -31],
      [66, -31.6],
    ],
    ink,
  );
  segment(pen, [56, -36], [56, -23], mid, 1);
}

function nearSide(pen: Pen, look: Look): void {
  const { ink, paper } = look.tones;
  shape(
    pen,
    [
      [-62, -31],
      [-80, -27],
      [-78, -24],
      [-56, -28],
    ],
    ink,
    0.2,
  );
  // The near wing sweeps down and back, an engine slung under it.
  shape(
    pen,
    [
      [20, -26],
      [-22, -10],
      [-36, -9],
      [-14, -27],
    ],
    ink,
    0.3,
  );
  segment(pen, [-16, -23], [-30, -12], paper, 0.8);
  engine(pen, 2, -13, look);
}

/** A jet airliner. */
export function airliner(pen: Pen, flying: number, look: Look): void {
  trails(pen, flying, look);
  gear(pen, 1 - flying, look);
  farSide(pen, look);
  fuselage(pen, look);
  nearSide(pen, look);
}
