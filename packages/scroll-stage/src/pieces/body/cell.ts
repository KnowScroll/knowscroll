import { curve, cuts, dot, type Spot } from '../../pen/marks.js';
import { chance, clamp, mix, TAU } from '../../pen/numbers.js';
import type { Pen } from '../../pen/pen.js';
import { FLESH, INK, PAPER, WARM, YELLOW } from '../../pen/tones.js';
import type { DrawPiece, PieceLook } from '../look.js';
import { body, inked } from '../nature/edge.js';

/** The wall of a reaching cell, as parts of its half box: from the left end over the top, round both arms and back. */
const REACHING: readonly Spot[] = [
  [-1, 0],
  [-0.94, -0.5],
  [-0.66, -0.82],
  [-0.22, -0.94],
  [0.34, -0.98],
  [0.82, -0.86],
  [1, -0.62],
  [0.82, -0.48],
  [0.44, -0.55],
  [0.16, -0.34],
  [0.1, 0],
  [0.16, 0.34],
  [0.44, 0.55],
  [0.82, 0.48],
  [1, 0.62],
  [0.82, 0.86],
  [0.34, 0.98],
  [-0.22, 0.94],
  [-0.66, 0.82],
  [-0.94, 0.5],
];

/** The wall as it stands now: round and a little uneven at rest, breathing slowly. */
function wall({ width, height, time, seed, is }: PieceLook): Spot[] {
  const reaching = is('reaching');
  const halfWide = width / 2 - 3;
  const halfHigh = height / 2 - 3;
  return REACHING.map(([x, y], index): Spot => {
    const turn = Math.PI + (index / REACHING.length) * TAU;
    const uneven = 0.93 + chance(index + seed * 3) * 0.07 + Math.sin(time * 0.9 + index * 1.7 + seed) * 0.012;
    const restX = Math.cos(turn) * halfWide * uneven;
    const restY = Math.sin(turn) * halfHigh * uneven;
    return [mix(restX, x * halfWide, reaching), mix(restY, y * halfHigh, reaching)];
  });
}

/** The wall itself: two black lines with the pale stuff between them. */
function membrane(pen: Pen, thread: boolean): void {
  inked(pen, 6.4);
  pen.stroke(thread ? YELLOW : PAPER, 2.8);
  pen.stroke(INK, 0.9, [1.2, 5]);
}

/** The kernel at the left, with its knots of thread and its small dark bead. */
function kernel(pen: Pen, x: number, y: number, radius: number, { thread, seed }: PieceLook): void {
  const spots = Array.from({ length: 10 }, (_, index): Spot => {
    const turn = (index / 10) * TAU;
    const reach = radius * (0.9 + chance(index + seed) * 0.18);
    return [x + Math.cos(turn) * reach * 1.08, y + Math.sin(turn) * reach * 0.94];
  });
  body(pen, spots, thread ? YELLOW : WARM[2], 2.2);
  // Grains of its thread, thickest towards the edge, and two loops of it.
  const grains = Math.round(clamp(radius * 1.4, 8, 30));
  for (let index = 0; index < grains; index += 1) {
    const turn = chance(index * 5 + seed) * TAU;
    const reach = (0.35 + chance(index * 7 + 2) * 0.48) * radius;
    dot(pen, x + Math.cos(turn) * reach, y + Math.sin(turn) * reach, clamp(radius * 0.06, 0.7, 1.8), INK);
  }
  for (const from of [2.2, 5]) {
    pen.beginPath();
    pen.arc(x, y, radius * 0.6, from, from + 1.3);
    pen.stroke(INK, 1);
  }
  dot(pen, x + radius * 0.24, y - radius * 0.16, Math.max(1.6, radius * 0.24), INK);
}

/** A few small bodies that float in the cell, out of the way of what is put inside it. */
function workings(pen: Pen, { width, height, time }: PieceLook): void {
  if (Math.min(width, height) < 62) return;
  for (const [x, y, turn] of [
    [-0.06, -0.3, 0.4],
    [-0.16, 0.31, -0.5],
    [-0.36, -0.2, 1.4],
  ] as const) {
    const drift = Math.sin(time * 0.6 + x * 20) * 1.2;
    pen.save();
    pen.translate(x * width + drift, y * height);
    pen.rotate(turn);
    pen.beginPath();
    pen.ellipse(0, 0, 7, 3.6, 0, 0, TAU);
    inked(pen, 1.4);
    pen.fill(FLESH);
    cuts(pen, INK, [
      [-4.4, -0.6, 3.4, 0.6, 1.2],
      [-1, -1.2, 3.6, 0.6, 1.2],
      [2.4, -0.6, 3.2, 0.6, 1.2],
    ]);
    pen.restore();
  }
}

/** Burst: the wall comes apart in pieces that drift outwards, and drops spill from it. */
function torn(pen: Pen, spots: readonly Spot[], share: number, look: PieceLook): void {
  const count = spots.length;
  for (let from = 0; from < count; from += 4) {
    const piece = [0, 1, 2, 3].map((step): Spot => spots[(from + step) % count] ?? [0, 0]);
    const [midX, midY] = piece[1] ?? [0, 0];
    const reach = Math.hypot(midX, midY) || 1;
    pen.save();
    pen.translate((midX / reach) * share * 5, (midY / reach) * share * 5);
    pen.translate(midX * (1 - share * 0.02), midY);
    pen.rotate((chance(from + look.seed) - 0.5) * share * 0.7);
    pen.translate(-midX, -midY);
    curve(pen, piece, false);
    membrane(pen, look.thread);
    pen.restore();
  }
  const drops = Math.round(clamp((look.width + look.height) / 22, 5, 16));
  for (let index = 0; index < drops; index += 1) {
    const turn = (index / drops) * TAU + chance(index);
    const reach = share * (0.55 + chance(index * 3 + look.seed) * 0.4);
    const x = Math.cos(turn) * (look.width / 2 - 4) * reach;
    const y = Math.sin(turn) * (look.height / 2 - 4) * reach;
    pen.beginPath();
    pen.arc(x, y, (1.6 + chance(index + 9) * 2.4) * share, 0, TAU);
    inked(pen, 1.4);
    pen.fill(look.thread ? YELLOW : FLESH);
  }
}

/** A cell: soft and a little uneven, seen through, its kernel at the left. */
export const drawCell: DrawPiece = (pen, look) => {
  const { width, height, thread } = look;
  const burst = look.is('burst');
  const spots = wall(look);
  if (burst < 0.99) {
    pen.save();
    pen.fade((thread ? 0.5 : 0.34) * (1 - burst));
    curve(pen, spots);
    pen.fill(thread ? YELLOW : PAPER);
    pen.restore();
  }
  workings(pen, look);
  const radius = clamp(Math.min(width, height) * 0.19, 4, 34);
  kernel(pen, -width * mix(0.2, 0.26, look.is('reaching')), height * burst * 0.08, radius, look);
  if (burst < 0.05) {
    curve(pen, spots);
    membrane(pen, thread);
  } else torn(pen, spots, burst, look);
};
