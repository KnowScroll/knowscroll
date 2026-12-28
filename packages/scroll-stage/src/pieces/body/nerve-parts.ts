import { dot, line, type Spot } from '../../pen/marks.js';
import type { Pen } from '../../pen/pen.js';
import { CREAM, EMBER_RGB, FLESH, INK, PAPER, RUST, YELLOW, YELLOW_RGB } from '../../pen/tones.js';
import type { PieceLook } from '../look.js';
import { disc, inked } from '../nature/edge.js';

/** A small round pocket with the grains it carries. */
export function pocket(pen: Pen, x: number, y: number, radius: number): void {
  disc(pen, x, y, radius, FLESH, 1.8);
  for (const [dx, dy] of [
    [-0.3, -0.2],
    [0.35, 0],
    [-0.1, 0.4],
  ] as const)
    dot(pen, x + dx * radius, y + dy * radius, Math.max(0.9, radius * 0.17), INK);
}

/** A four-pointed spark. */
function spark(pen: Pen, x: number, y: number, size: number, colour: string): void {
  const thin = size * 0.24;
  pen.beginPath();
  pen.moveTo(x, y - size);
  for (const [px, py] of [
    [thin, -thin],
    [size, 0],
    [thin, thin],
    [0, size],
    [-thin, thin],
    [-size, 0],
    [-thin, -thin],
  ] as const)
    pen.lineTo(x + px, y + py);
  pen.closePath();
  inked(pen, 2.2);
  pen.fill(colour);
}

/** The arm from one end of the box to where the swelling begins. */
export interface Arm {
  readonly from: number;
  readonly to: number;
  /** Half its thickness. */
  readonly half: number;
}

/** A firing nerve: its rim lights up, and sparks run along the arm towards the right. `glows` are places on the rim. */
export function firing(pen: Pen, rim: () => void, glows: readonly Spot[], arm: Arm, look: PieceLook): void {
  const share = look.is('firing');
  if (share <= 0.02) return;
  const { thread, time, seed } = look;
  const light = thread ? YELLOW_RGB : EMBER_RGB;
  pen.save();
  pen.fade(share);
  for (const [x, y] of glows) pen.glow(x, y, 18, light, 0.6);
  // The bright rim lies round the black wall and never replaces it: the shape stays.
  rim();
  pen.stroke(thread ? YELLOW : RUST, 12);
  rim();
  pen.stroke(thread ? INK : PAPER, 7.4);
  rim();
  pen.stroke(INK, 3.6);
  const size = Math.max(3, Math.min(8, look.height * 0.07));
  for (let index = 0; index < 4; index += 1) {
    const along = (((time * 0.6 + index / 4 + seed * 0.13) % 1) + 1) % 1;
    const side = index % 2 === 0 ? -1 : 1;
    const x = arm.from + (arm.to - arm.from) * along;
    spark(pen, x, side * (arm.half + size + 2), size, thread ? YELLOW : CREAM);
  }
  pen.restore();
}

/** The thread that runs down the middle of an arm. */
export function core(pen: Pen, from: number, to: number): void {
  line(
    pen,
    [
      [from, 0],
      [to, 0],
    ],
    INK,
    1,
    [9, 4],
  );
}

/** The flesh of a nerve: one solid body with its wall round it. */
export function flesh(pen: Pen, trace: () => void, thread: boolean): void {
  trace();
  inked(pen, 5);
  pen.fill(thread ? YELLOW : CREAM);
  // A second, fine line inside the wall: it is a skin, not a pipe.
  pen.save();
  trace();
  pen.clip();
  trace();
  pen.stroke(FLESH, 9);
  trace();
  pen.stroke(INK, 3);
  pen.restore();
}
