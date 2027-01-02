import { dot, line, ring, type Spot } from '../../pen/marks.js';
import { TAU } from '../../pen/numbers.js';
import type { Pen } from '../../pen/pen.js';
import { INK, PAPER } from '../../pen/tones.js';
import type { Stuff } from '../kit.js';

/** The spot `reach` from `from` in the direction `angle` (y runs downward, so a growing angle turns clockwise). */
export const polar = ([x, y]: Spot, angle: number, reach: number): Spot => [
  x + Math.cos(angle) * reach,
  y + Math.sin(angle) * reach,
];

/**
 * The angle of a lever about `pivot` whose end, `arm` long, is held by a rod of length `rod` to the pin at `pin`: where the
 * two circles cross. The crank moves the pin, and this gives the lever that follows it.
 */
export function leverAngle(pivot: Spot, arm: number, pin: Spot, rod: number): number {
  const dx = pin[0] - pivot[0];
  const dy = pin[1] - pivot[1];
  const away = Math.hypot(dx, dy);
  const lean = Math.acos(Math.max(-1, Math.min(1, (arm * arm + away * away - rod * rod) / (2 * arm * away))));
  return Math.atan2(dy, dx) - lean;
}

/** Where a slider on the line y = `level` is, `rod` behind the crank pin: the crosshead of a level engine. */
export function sliderAt(pin: Spot, level: number, rod: number): number {
  const rise = pin[1] - level;
  return pin[0] - Math.sqrt(rod * rod - rise * rise);
}

/** A bar from pin to pin with its two bearings. */
export function bar(pen: Pen, from: Spot, to: Spot, width: number, stuff: Stuff): void {
  if (stuff.thread) line(pen, [from, to], INK, width + 1.8);
  line(pen, [from, to], stuff.body, width);
  if (width > 3) line(pen, [from, to], stuff.thread ? PAPER : stuff.cut, width * 0.14);
  for (const spot of [from, to]) pin(pen, spot, width * 0.75 + 0.8, stuff);
}

/** A round bearing with its pin. */
export function pin(pen: Pen, [x, y]: Spot, radius: number, stuff: Stuff): void {
  dot(pen, x, y, radius + 0.7, INK);
  dot(pen, x, y, radius, stuff.thread ? stuff.mid : INK);
  ring(pen, x, y, radius * 0.6, Math.max(0.5, radius * 0.16), stuff.cut);
}

/** A great cast wheel: a heavy rim, curved arms and the hub. */
export function flywheel(pen: Pen, [x, y]: Spot, radius: number, turn: number, arms: number, stuff: Stuff): void {
  const rim = radius * 0.17;
  ring(pen, x, y, radius - rim / 2, rim + 1.6, INK);
  if (stuff.thread) ring(pen, x, y, radius - rim / 2, rim, stuff.body);
  ring(pen, x, y, radius - rim, 0.8, stuff.cut);
  for (let arm = 0; arm < arms; arm += 1) {
    const angle = turn + (arm / arms) * TAU;
    for (const [width, colour] of [
      [radius * 0.12 + 1.6, INK],
      [radius * 0.12, stuff.thread ? stuff.body : INK],
    ] as const) {
      pen.beginPath();
      pen.moveTo(x, y);
      pen.quadraticCurveTo(...polar([x, y], angle - 0.34, radius * 0.5), ...polar([x, y], angle, radius - rim));
      pen.stroke(colour, width);
    }
  }
  pen.beginPath();
  pen.arc(x, y, radius - rim * 0.42, -2.7, -1.5);
  pen.stroke(stuff.thread ? PAPER : stuff.cut, rim * 0.22);
  pin(pen, [x, y], radius * 0.15, stuff);
}
