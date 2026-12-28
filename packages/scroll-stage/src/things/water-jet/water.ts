import { cuts, dot, line, type Spot } from '../../pen/marks.js';
import type { Pen } from '../../pen/pen.js';

export interface Jet {
  /** Where it leaves its mouth, and how far its top leans to the side. */
  readonly y: number;
  readonly lean: number;
  /** 0 nothing comes out, 1 it stands at its full height. */
  readonly strength: number;
  readonly time: number;
  readonly colour: string;
  readonly edge: string;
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

function column(pen: Pen, jet: Jet, high: number): void {
  const left = side(jet, high, -1);
  const right = side(jet, high, 1);
  pen.beginPath();
  left.forEach((spot, index) => (index === 0 ? pen.moveTo(...spot) : pen.lineTo(...spot)));
  [...right].reverse().forEach((spot) => pen.lineTo(...spot));
  pen.closePath();
}

/** The broken head of the column: tongues that shoot up, and two heavy ones that curl over and fall. */
function head(pen: Pen, jet: Jet, x: number, y: number, size: number): void {
  const at = (dx: number, dy: number, turn = 0): Spot => [
    x + dx * size,
    y + (dy + Math.sin(jet.time * 8 + turn) * 1.6) * size,
  ];
  pen.beginPath();
  pen.moveTo(...at(-10, 14));
  pen.quadraticCurveTo(...at(-22, -2), ...at(-32, 30, 1));
  pen.quadraticCurveTo(...at(-35, -10), ...at(-14, -5));
  pen.quadraticCurveTo(...at(-18, -12), ...at(-19, -19, 2));
  pen.quadraticCurveTo(...at(-8, -12), ...at(-7, -7));
  pen.quadraticCurveTo(...at(-7, -20), ...at(-2, -29, 3));
  pen.quadraticCurveTo(...at(2, -16), ...at(4, -10));
  pen.quadraticCurveTo(...at(8, -22), ...at(17, -24, 4));
  pen.quadraticCurveTo(...at(12, -12), ...at(14, -7));
  pen.quadraticCurveTo(...at(36, -13), ...at(33, 27, 5));
  pen.quadraticCurveTo(...at(23, -1), ...at(10, 14));
  pen.closePath();
}

/** Foam churning round the mouth, where the water breaks out. */
function foam(pen: Pen, jet: Jet, size: number): void {
  pen.beginPath();
  for (const [index, [x, rise, radius]] of (
    [
      [-12, 2, 5],
      [-6, 6, 7],
      [3, 8, 6],
      [10, 4, 7],
      [16, 1, 4],
    ] as const
  ).entries()) {
    const cy = jet.y - (rise + Math.sin(jet.time * 9 + index * 2) * 1.2) * size;
    pen.moveTo(x * size + radius * size, cy);
    pen.arc(x * size, cy, radius * size, 0, Math.PI * 2);
  }
}

/** Drops thrown out of the head, falling on both sides. */
function spray(pen: Pen, jet: Jet, x: number, y: number): void {
  for (let index = 0; index < 16; index += 1) {
    const age = (jet.time * 0.9 + index / 16) % 1;
    const way = index % 2 === 0 ? -1 : 1;
    const reach = 14 + (index % 5) * 5;
    const at: Spot = [x + way * (14 + reach * age), y - 14 - (index % 3) * 6 + age * age * 68];
    const radius = 2.3 - (index % 3) * 0.5;
    dot(pen, at[0], at[1], radius + 1.1, jet.edge);
    dot(pen, at[0], at[1], radius, jet.colour);
  }
}

/** The white column, its broken head and the drops that fall from it. */
export function drawColumn(pen: Pen, jet: Jet): void {
  if (jet.strength < 0.03) return;
  const high = HEIGHT * jet.strength;
  const size = 0.35 + jet.strength * 0.65;
  const top = jet.y - high;
  // All the black edges first, so that the parts run together into one body of water.
  const parts = [() => column(pen, jet, high), () => head(pen, jet, jet.lean, top, size), () => foam(pen, jet, size)];
  for (const trace of parts) {
    trace();
    pen.stroke(jet.edge, 2.6);
  }
  for (const trace of parts) {
    trace();
    pen.fill(jet.colour);
  }
  // Streaks that climb with the water.
  const climb = (jet.time * 1.6) % 1;
  for (let index = 0; index < 9; index += 1) {
    const share = (index + climb) / 9.5;
    const x = jet.lean * share * share + ((index % 3) - 1) * (1.4 + share * 4);
    cuts(pen, jet.edge, [[x, jet.y - high * share, 15 * jet.strength, 0.75, -Math.PI / 2 + ((index % 3) - 1) * 0.06]]);
  }
  spray(pen, jet, jet.lean, top);
}

/** A fountain's water comes down again in two arcs, into its basin. */
export function drawStreams(pen: Pen, jet: Jet): void {
  if (jet.strength < 0.03) return;
  const top = jet.y - HEIGHT * jet.strength;
  for (const way of [-1, 1]) {
    pen.beginPath();
    pen.moveTo(way * 16, top + 14);
    pen.bezierCurveTo(way * 36, top + 20, way * 42, top + 52, way * 39, -23);
    pen.stroke(jet.edge, 5 * jet.strength);
    pen.stroke(jet.colour, 2.8 * jet.strength);
  }
}

/** A burst pipe that has been shut off still drips. */
export function drawDrips(pen: Pen, jet: Jet, amount: number): void {
  if (amount < 0.03) return;
  pen.save();
  pen.fade(amount);
  for (let index = 0; index < 3; index += 1) {
    const age = (jet.time * 0.8 + index / 3) % 1;
    const at: Spot = [6 + index * 3, -16 + age * age * 13];
    line(pen, [at, [at[0], at[1] + 2.4]], jet.edge, 3.4);
    line(pen, [at, [at[0], at[1] + 2.4]], jet.colour, 1.7);
  }
  pen.restore();
}
