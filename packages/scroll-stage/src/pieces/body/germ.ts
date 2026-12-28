import { curve, dot, type Spot } from '../../pen/marks.js';
import { chance, mix, TAU } from '../../pen/numbers.js';
import type { Pen } from '../../pen/pen.js';
import { CREAM, INK, PAPER, WARM, WATER, YELLOW } from '../../pen/tones.js';
import type { DrawPiece, PieceLook } from '../look.js';
import { body, inked } from '../nature/edge.js';

/** The rod seen from the side, as parts of its half length and half height. */
const ROD: readonly Spot[] = [
  [-1, -0.3],
  [-0.78, -0.92],
  [-0.2, -0.96],
  [0.3, -0.9],
  [0.82, -0.94],
  [1, -0.36],
  [1, 0.36],
  [0.82, 0.94],
  [0.3, 0.9],
  [-0.2, 0.96],
  [-0.78, 0.92],
  [-1, 0.3],
];

interface Rod {
  readonly x: number;
  readonly long: number;
  readonly high: number;
}

/** The rod's wall: smooth while it lives, crumpled and caved in when it is dead. */
function wall({ x, long, high }: Rod, dead: number, seed: number): Spot[] {
  return ROD.map(([px, py], index): Spot => {
    const shrunk = 1 - dead * (0.1 + chance(index + seed) * 0.36) * (index % 2 === 0 ? 1 : 0.3);
    return [x + px * long * shrunk, py * high * shrunk];
  });
}

/** The long whips at its tail, which beat while it lives and hang slack when it is dead. */
function whips(pen: Pen, { x, long, high }: Rod, { time, width, seed, is }: PieceLook): void {
  const dead = is('dead');
  const end = -width / 2 + 3;
  const root = x - long * 0.94;
  for (const [from, to] of [
    [-0.45, -1.15],
    [0.05, 0.12],
    [0.5, 1.2],
  ] as const) {
    const spots = Array.from({ length: 7 }, (_, step): Spot => {
      const share = step / 6;
      const beat = Math.sin(share * 9 - time * 8 + from * 5 + seed) * high * 0.24 * share * (1 - dead);
      const droop = dead * high * share * share * 1.3;
      return [root + (end - root) * share * (1 - dead * 0.25), high * (from + (to - from) * share) + beat + droop];
    });
    curve(pen, spots, false);
    inked(pen, 1.7);
  }
}

/** The hairs all round it. */
function hairs(pen: Pen, { x, long, high }: Rod, dead: number): void {
  const count = Math.round((long + high) / 4.2);
  pen.beginPath();
  for (let index = 0; index < count; index += 1) {
    const turn = (index / count) * TAU + 0.2;
    // A rounded oblong, so that the hairs stand on the wall of the rod and not on an egg.
    const [cos, sin] = [Math.cos(turn), Math.sin(turn)];
    const px = x + Math.sign(cos) * Math.abs(cos) ** 0.6 * long * (1 - dead * 0.2);
    const py = Math.sign(sin) * Math.abs(sin) ** 0.6 * high * (1 - dead * 0.2);
    const reach = 3.4 * (1 - dead * 0.5);
    pen.moveTo(px, py);
    pen.lineTo(px + cos * reach + dead * 1.5, py + sin * reach + dead * 2);
  }
  inked(pen, 1.1);
}

/** What is inside: a tangled thread and small dark grains. When it dies the thread knots up. */
function innards(pen: Pen, { x, long, high }: Rod, dead: number, { seed, time }: PieceLook): void {
  const tangle = Array.from({ length: 9 }, (_, index): Spot => {
    const sway = Math.sin(index * 2.3 + seed + time * 1.2 * (1 - dead)) * high * 0.36;
    const open = [(index / 8 - 0.5) * long * 1.1 + long * 0.1, sway * (index % 2 === 0 ? 1 : -0.7)] as const;
    const knot = [Math.cos(index * 2.5) * long * 0.2, Math.sin(index * 2.5) * high * 0.34] as const;
    return [x + mix(open[0], knot[0], dead), mix(open[1], knot[1], dead)];
  });
  curve(pen, tangle, false);
  pen.stroke(dead > 0.5 ? INK : WATER, Math.max(1.6, high * 0.12));
  curve(pen, tangle, false);
  pen.stroke(INK, 0.9);
  for (let index = 0; index < 9; index += 1) {
    const px = x + (chance(index + seed * 2) - 0.5) * long * 1.5;
    const py = (chance(index * 3 + 7) - 0.5) * high * 1.2;
    dot(pen, px, py, Math.max(0.9, high * 0.05), INK);
  }
}

/** What has leaked out of a dead one. */
function leak(pen: Pen, { x, long, high }: Rod, dead: number, { seed }: PieceLook): void {
  for (let index = 0; index < 5; index += 1) {
    const px = x + long * (0.1 + chance(index + seed) * 0.8);
    const py = high * (1.02 + chance(index * 3 + seed) * 0.42);
    pen.beginPath();
    pen.arc(px, py, Math.max(1.2, high * 0.1) * dead, 0, TAU);
    inked(pen, 1.4);
    pen.fill(WARM[1]);
  }
}

/** A germ: a hairy rod with whips behind it. Dead, it lies crumpled and grey. */
export const drawGerm: DrawPiece = (pen, look) => {
  const { width, height, time, thread, seed } = look;
  const dead = look.is('dead');
  const rod: Rod = { x: width * 0.16, long: width * 0.29, high: height * 0.29 };
  pen.save();
  pen.translate(0, Math.sin(time * 2.1 + seed) * 1.2 * (1 - dead));
  whips(pen, rod, look);
  hairs(pen, rod, dead);
  const spots = wall(rod, dead, seed);
  body(pen, spots, thread ? YELLOW : dead > 0.5 ? WARM[1] : CREAM, 2.6);
  if (dead < 0.5) {
    curve(
      pen,
      spots.map(([x, y]): Spot => [rod.x + (x - rod.x) * 0.82, y * 0.72]),
    );
    pen.stroke(thread ? INK : PAPER, 1.6);
  }
  innards(pen, rod, dead, look);
  pen.restore();
  if (dead > 0.05) leak(pen, rod, dead, look);
};
