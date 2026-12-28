import { curve, type Spot } from '../../pen/marks.js';
import { chance, clamp, mix, TAU } from '../../pen/numbers.js';
import type { Pen } from '../../pen/pen.js';
import { PAPER, YELLOW, YELLOW_RGB } from '../../pen/tones.js';
import type { DrawPiece, PieceLook } from '../look.js';
import { grain } from '../nature/grain.js';
import { membrane } from './wall.js';

/** The bag: where its middle is, how big, and how wide its mouth gapes to the right, in radians to each side. */
interface Bag {
  readonly x: number;
  readonly radius: number;
  readonly mouth: number;
}

/** The lips of the mouth curl outwards: the lower one for side 1, the upper for -1. */
function lipOf({ x, radius, mouth }: Bag, side: number): Spot {
  return [
    x + Math.cos(mouth) * radius + mouth * radius * 0.22,
    side * (Math.sin(mouth) * radius + mouth * radius * 0.16),
  ];
}

function bagPath(pen: Pen, bag: Bag): void {
  const { x, radius, mouth } = bag;
  pen.beginPath();
  if (mouth < 0.03) {
    pen.arc(x, 0, radius, 0, TAU);
    pen.closePath();
    return;
  }
  pen.moveTo(...lipOf(bag, 1));
  pen.quadraticCurveTo(
    x + Math.cos(mouth) * radius,
    Math.sin(mouth) * radius,
    x + Math.cos(mouth + 0.2) * radius,
    Math.sin(mouth + 0.2) * radius,
  );
  pen.arc(x, 0, radius, mouth + 0.2, TAU - mouth - 0.2);
  pen.quadraticCurveTo(x + Math.cos(mouth) * radius, -Math.sin(mouth) * radius, ...lipOf(bag, -1));
}

/** The grains: huddled in the bag, or on their way out of its mouth. */
function load(pen: Pen, bag: Bag, spilled: number, { width, time, seed, thread }: PieceLook): void {
  const radius = clamp(bag.radius * 0.15, 1.8, 7);
  const count = 8;
  for (let index = 0; index < count; index += 1) {
    const reach = bag.radius * 0.64 * Math.sqrt((index + 0.3) / count);
    const turn = index * 2.4 + seed;
    const inside = [bag.x + Math.cos(turn) * reach, Math.sin(turn) * reach] as const;
    // Some stay behind; the rest stream out of the mouth and fan apart.
    const goes = index % 4 === 3 ? 0 : spilled;
    const far = chance(index * 3 + seed);
    const outside = [
      mix(bag.x + bag.radius * 0.8, width / 2 - radius - 2, far),
      (chance(index + seed * 5) - 0.5) * bag.radius * (0.7 + far),
    ] as const;
    const tremble = Math.sin(time * 3 + index * 2) * 0.7;
    grain(pen, mix(inside[0], outside[0], goes) + tremble, mix(inside[1], outside[1], goes), radius, thread);
  }
}

/** A small round bag with grains in it. It opens at its right and lets them out; then it stands empty. */
export const drawPocket: DrawPiece = (pen, look) => {
  const { width, thread } = look;
  const opening = look.is('opening');
  const empty = look.is('empty');
  const open = clamp(opening + empty);
  const whole = width / 2 - 4;
  const bag: Bag = { x: -whole * 0.2 * open, radius: whole * (1 - 0.2 * open), mouth: open * 0.85 };
  if (thread) pen.glow(0, 0, width * 0.7, YELLOW_RGB, 0.35);
  pen.save();
  pen.fade(0.45);
  bagPath(pen, bag);
  // The wash bows out across the mouth.
  if (bag.mouth >= 0.03) pen.quadraticCurveTo(bag.x + bag.radius * 1.2, 0, ...lipOf(bag, 1));
  pen.fill(thread ? YELLOW : PAPER);
  pen.restore();
  bagPath(pen, bag);
  membrane(pen, thread, clamp(width * 0.09, 4.4, 6.4));
  // A shine on the upper left of the bag.
  curve(
    pen,
    [3.5, 3.9, 4.3].map((turn): Spot => [
      bag.x + Math.cos(turn) * bag.radius * 0.72,
      Math.sin(turn) * bag.radius * 0.72,
    ]),
    false,
  );
  pen.stroke(PAPER, 1.6);
  if (empty < 0.99) {
    pen.save();
    pen.fade(1 - empty);
    load(pen, bag, open, look);
    pen.restore();
  }
};
