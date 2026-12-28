import { curve, gouge, puff, shape, smoke, type Spot } from '../../pen/marks.js';
import { chance } from '../../pen/numbers.js';
import type { Pen } from '../../pen/pen.js';
import { CREAM, EMBER_RGB, INK, WARM } from '../../pen/tones.js';
import { drawFlames } from '../flame.js';
import type { Look } from '../look.js';

export interface Mouth {
  readonly at: Spot;
  /** The ways the lava runs down from it. */
  readonly streams: readonly (readonly Spot[])[];
}

/** A point of a path, `at` of the way along its pieces. */
function along(path: readonly Spot[], at: number): Spot {
  const from = path[Math.floor(at)] ?? path[path.length - 1] ?? [0, 0];
  const to = path[Math.ceil(at)] ?? from;
  const part = at % 1;
  return [from[0] + (to[0] - from[0]) * part, from[1] + (to[1] - from[1]) * part];
}

/** A tongue of lava that winds down, swells towards its front and has come only as far as `share`. */
function stream(pen: Pen, path: readonly Spot[], share: number): void {
  const reach = share * (path.length - 1);
  const steps = 22;
  const left: Spot[] = [];
  const right: Spot[] = [];
  for (let step = 0; step <= steps; step += 1) {
    const at = (reach * step) / steps;
    const [x, y] = along(path, at);
    const [aheadX, aheadY] = along(path, Math.min(path.length - 1, at + 0.2));
    const [backX, backY] = along(path, Math.max(0, at - 0.2));
    const long = Math.hypot(aheadX - backX, aheadY - backY) || 1;
    const nx = -(aheadY - backY) / long;
    const ny = (aheadX - backX) / long;
    const wind = Math.sin(at * 5 + path.length) * 2.4;
    const half = 1.1 + (step / steps) * 2.6 + (step >= steps - 1 ? 0.9 : 0);
    left.push([x + nx * (wind + half), y + ny * (wind + half)]);
    right.push([x + nx * (wind - half), y + ny * (wind - half)]);
  }
  curve(pen, [...left, ...right.reverse()]);
  pen.stroke(INK, 3);
  pen.fill(CREAM);
}

/** The column of ash: heaped clouds that churn, each larger than the one under it. */
const COLUMN: readonly (readonly [x: number, y: number, radius: number])[] = [
  [-2, -20, 12],
  [7, -34, 15],
  [-13, -44, 17],
  [20, -52, 18],
  [-30, -58, 16],
  [4, -62, 23],
  [38, -64, 16],
  [-14, -76, 20],
  [24, -80, 22],
];

function ash(pen: Pen, [x, y]: Spot, amount: number, time: number): void {
  COLUMN.forEach(([dx, dy, radius], index) => {
    const churn = 1 + Math.sin(time * 1.4 + index * 2.3) * 0.07;
    pen.save();
    pen.translate(x + dx * amount, y + dy * amount);
    pen.scale((radius * churn * amount) / 30);
    puff(pen, index % 3 === 0 ? WARM[2] : WARM[3], index & 1);
    pen.restore();
  });
  const drift = { x: x + 20, y: y - 84, puffs: 6, size: 9 * amount, rise: 18, wind: 62, seed: 2, speed: 0.08 };
  smoke(pen, drift, time, WARM[3], 0.8 * amount);
}

/** Red-hot stones flung out on high arcs, each with the streak of its flight. */
function bombs(pen: Pen, [x, y]: Spot, amount: number, time: number): void {
  for (let bomb = 0; bomb < 12; bomb += 1) {
    const age = (((time * 0.45 + chance(bomb)) % 1) + 1) % 1;
    const side = (chance(bomb + 4) - 0.5) * 2;
    const at = (when: number): Spot => [
      x + side * when * 92,
      y - 6 - (when * 160 - when * when * 140) * (0.5 + chance(bomb + 9) * 0.5) * amount,
    ];
    const [bombX, bombY] = at(age);
    const [wasX, wasY] = at(Math.max(0, age - 0.13));
    const size = (2 + chance(bomb + 2) * 2.4) * amount;
    pen.beginPath();
    gouge(
      pen,
      bombX,
      bombY,
      Math.hypot(wasX - bombX, wasY - bombY),
      size * 0.7,
      Math.atan2(wasY - bombY, wasX - bombX),
    );
    pen.fill(INK);
    shape(
      pen,
      [
        [bombX - size, bombY],
        [bombX - size * 0.2, bombY - size],
        [bombX + size, bombY - size * 0.3],
        [bombX + size * 0.5, bombY + size * 0.9],
      ],
      INK,
      0.4,
      bomb + 1,
    );
  }
}

/** Fire and stone thrown from the mouth, the ash cloud over it, and lava down the sides. */
export function erupt(pen: Pen, { at, streams }: Mouth, amount: number, look: Look): void {
  if (amount < 0.02) return;
  const [x, y] = at;
  const { time } = look;
  ash(pen, at, amount, time);
  pen.glow(x, y - 10, 70 * amount, EMBER_RGB, 0.7 * amount);
  for (const path of streams) stream(pen, path, amount);
  for (const [dx, width, height, seed] of [
    [-12, 22, 36, 8],
    [12, 22, 42, 5],
    [0, 30, 64, 3],
  ] as const) {
    drawFlames(pen, { x: x + dx, y: y + 4, width, height: height * amount, seed }, time, false);
  }
  bombs(pen, at, amount, time);
}
