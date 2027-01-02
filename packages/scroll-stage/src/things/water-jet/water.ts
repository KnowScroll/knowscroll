import { cuts, dot, line, type Spot } from '../../pen/marks.js';
import type { Pen } from '../../pen/pen.js';
import { INK, PAPER, WATER } from '../../pen/tones.js';

export interface Jet {
  /** Where it leaves its mouth, and how far its top leans to the side. */
  readonly y: number;
  readonly lean: number;
  /** 0 nothing comes out, 1 it stands at its full height. */
  readonly strength: number;
  readonly time: number;
}

const HEIGHT = 118;

/** One side of the column from foot to head: it widens as it climbs and it is never still. */
function side(jet: Jet, high: number, sign: -1 | 1): readonly Spot[] {
  return Array.from({ length: 11 }, (_, index) => {
    const share = index / 10;
    const ragged = index % 2 === 0 ? 2.6 : -0.6;
    const swell = Math.sin(share * 19 - jet.time * 9 + sign) * 1.4 + ragged;
    const half = 5.5 + share ** 1.6 * 9 + swell * share;
    return [jet.lean * share * share + sign * half, jet.y - high * share];
  });
}

function column(pen: Pen, jet: Jet, high: number, wide = 1): void {
  const middle = (spot: Spot): Spot => {
    const lean = jet.lean * ((jet.y - spot[1]) / high) ** 2;
    return [lean + (spot[0] - lean) * wide, spot[1]];
  };
  const left = side(jet, high, -1).map(middle);
  const right = side(jet, high, 1).map(middle);
  pen.beginPath();
  left.forEach((spot, index) => (index === 0 ? pen.moveTo(...spot) : pen.lineTo(...spot)));
  [...right].reverse().forEach((spot) => pen.lineTo(...spot));
  pen.closePath();
}

/** Clusters of round bursts of water: the head where it breaks and falls, and the churning at the mouth. */
function bursts(
  pen: Pen,
  jet: Jet,
  at: Spot,
  size: number,
  round: readonly (readonly [number, number, number])[],
): void {
  pen.beginPath();
  round.forEach(([x, y, radius], index) => {
    const bob = Math.sin(jet.time * 8 + index * 2) * 1.3;
    const cx = at[0] + x * size;
    const cy = at[1] + (y + bob) * size;
    pen.moveTo(cx + radius * size, cy);
    pen.arc(cx, cy, radius * size, 0, Math.PI * 2);
  });
}

const HEAD = [
  [0, -6, 12],
  [-14, 0, 9],
  [14, 0, 9],
  [-24, 10, 6.5],
  [24, 10, 6.5],
  [-7, -15, 7],
  [8, -14, 7],
  [-29, 22, 4],
  [29, 22, 4],
] as const;

const FOOT = [
  [-12, -2, 5],
  [-6, -6, 7],
  [3, -8, 6],
  [10, -4, 7],
  [16, -1, 4],
] as const;

/** Drops thrown out of the head, falling on both sides. */
function spray(pen: Pen, jet: Jet, x: number, y: number): void {
  for (let index = 0; index < 18; index += 1) {
    const age = (jet.time * 0.9 + index / 18) % 1;
    const way = index % 2 === 0 ? -1 : 1;
    const reach = 14 + (index % 5) * 5;
    const at: Spot = [x + way * (16 + reach * age), y - 8 - (index % 3) * 7 + age * age * 74];
    const radius = 2.4 - (index % 3) * 0.5;
    dot(pen, at[0], at[1], radius + 1, INK);
    dot(pen, at[0], at[1], radius, WATER);
  }
}

/**
 * The column, its head of spray and the drops that fall from it. It is grey-blue with white down its middle whatever else is
 * yellow: a pale column reads as a tree trunk, and a yellow one as fire.
 */
export function drawColumn(pen: Pen, jet: Jet): void {
  if (jet.strength < 0.03) return;
  const high = HEIGHT * jet.strength;
  const size = 0.35 + jet.strength * 0.65;
  const top: Spot = [jet.lean, jet.y - high];
  const parts = [
    () => column(pen, jet, high),
    () => bursts(pen, jet, top, size, HEAD),
    () => bursts(pen, jet, [0, jet.y], size, FOOT),
  ];
  // All the dark edges first, so that the parts run together into one body of water.
  for (const trace of parts) {
    trace();
    pen.stroke(INK, 2.4);
  }
  for (const trace of parts) {
    trace();
    pen.fill(WATER);
  }
  column(pen, jet, high, 0.42);
  pen.fill(PAPER);
  bursts(pen, jet, top, size * 0.62, HEAD);
  pen.fill(PAPER);
  bursts(pen, jet, [0, jet.y], size * 0.55, FOOT);
  pen.fill(PAPER);
  // Streaks that climb with the water.
  const climb = (jet.time * 1.6) % 1;
  for (let index = 0; index < 9; index += 1) {
    const share = (index + climb) / 9.5;
    const x = jet.lean * share * share + ((index % 3) - 1) * (1.4 + share * 3);
    cuts(pen, WATER, [[x, jet.y - high * share, 15 * jet.strength, 0.8, -Math.PI / 2 + ((index % 3) - 1) * 0.06]]);
  }
  spray(pen, jet, ...top);
}

/** A fountain's water comes down again in two arcs, into its basin. */
export function drawStreams(pen: Pen, jet: Jet): void {
  if (jet.strength < 0.03) return;
  const top = jet.y - HEIGHT * jet.strength;
  for (const way of [-1, 1]) {
    pen.beginPath();
    pen.moveTo(way * 16, top + 14);
    pen.bezierCurveTo(way * 36, top + 20, way * 42, top + 52, way * 37, -23);
    pen.stroke(INK, 6 * jet.strength);
    pen.stroke(WATER, 3.8 * jet.strength);
  }
}

/** A burst pipe that has been shut off still drips. */
export function drawDrips(pen: Pen, jet: Jet, amount: number): void {
  if (amount < 0.03) return;
  pen.save();
  pen.fade(amount);
  for (let index = 0; index < 3; index += 1) {
    const age = (jet.time * 0.8 + index / 3) % 1;
    const at: Spot = [-4 + index * 4, jet.y + 2 + age * age * 14];
    line(pen, [at, [at[0], at[1] + 2.6]], INK, 4);
    line(pen, [at, [at[0], at[1] + 2.6]], WATER, 2.2);
  }
  pen.restore();
}
