import { line, type Spot } from '../../pen/marks.js';
import { TAU } from '../../pen/numbers.js';
import type { Pen } from '../../pen/pen.js';
import { INK, PAPER } from '../../pen/tones.js';
import type { PieceLook } from '../look.js';
import { bodyColour, cutColour, RIM } from '../rim.js';

/** What the metal parts of a bench share: round things with their rim, holes that can be seen through, wires and pins. */
export const rimColour = (thread: boolean): string => (thread ? INK : PAPER);

/** A round stroke with its rim: a wire, a turn of a spring, a thin bar. */
export function wire(pen: Pen, spots: readonly Spot[], width: number, thread: boolean): void {
  line(pen, spots, rimColour(thread), width + RIM * 1.6);
  line(pen, spots, bodyColour(thread), width);
}

/**
 * Traces a closed outline into the path, always the same way round, and a `hole` the other way, so that filling leaves it open whatever
 * order its spots were given in.
 */
export function trace(pen: Pen, spots: readonly Spot[], hole = false): void {
  const turn = spots.reduce((sum, [x, y], index) => {
    const [nextX, nextY] = spots[(index + 1) % spots.length] ?? [x, y];
    return sum + x * nextY - nextX * y;
  }, 0);
  const ordered = turn < 0 !== hole ? [...spots].reverse() : spots;
  ordered.forEach((spot, index) => (index === 0 ? pen.moveTo(...spot) : pen.lineTo(...spot)));
  pen.closePath();
}

/** The spots of a circle, clockwise from `turn`. */
export function circle(x: number, y: number, radius: number, turn = 0): readonly Spot[] {
  const steps = Math.max(16, Math.round(radius * 0.9));
  return Array.from({ length: steps }, (_, index): Spot => {
    const angle = turn + (index / steps) * TAU;
    return [x + Math.cos(angle) * radius, y + Math.sin(angle) * radius];
  });
}

/** Fills one body made of an outline and the holes through it, rim and all. */
export function pierced(
  pen: Pen,
  outline: readonly Spot[],
  holes: readonly (readonly Spot[])[],
  thread: boolean,
): void {
  pen.beginPath();
  trace(pen, outline);
  for (const hole of holes) trace(pen, hole, true);
  pen.stroke(rimColour(thread), RIM * 2);
  pen.fill(bodyColour(thread));
}

/** A round boss with a pin through it: a pale ring and a dot in the middle. */
export function pin(pen: Pen, x: number, y: number, radius: number, thread: boolean): void {
  pen.beginPath();
  pen.arc(x, y, radius, 0, TAU);
  pen.fill(bodyColour(thread));
  pen.stroke(cutColour(thread), Math.min(1.4, radius * 0.3));
  pen.beginPath();
  pen.arc(x, y, radius * 0.34, 0, TAU);
  pen.fill(cutColour(thread));
}

/**
 * The face of metal that was cut through, as old engravings show it: slanting strokes close together. The area is upright, from
 * `left, top`.
 */
export function hatch(pen: Pen, left: number, top: number, width: number, height: number, thread: boolean): void {
  pen.save();
  pen.beginPath();
  pen.rect(left + 1, top + 1, Math.max(0, width - 2), Math.max(0, height - 2));
  pen.clip();
  pen.beginPath();
  for (let at = 2; at < width + height; at += 6) {
    pen.moveTo(left + at, top);
    pen.lineTo(left + at - height, top + height);
  }
  pen.stroke(cutColour(thread), 0.9);
  pen.restore();
}

/**
 * For a piece that lies along the longer side of its box. It draws with `long` running to the right and `short` downwards, and turns the
 * whole a quarter when the box is tall.
 */
export function alongLonger(pen: Pen, look: PieceLook, draw: (long: number, short: number) => void): void {
  const tall = look.height > look.width;
  pen.save();
  if (tall) pen.rotate(TAU / 4);
  draw(tall ? look.height : look.width, tall ? look.width : look.height);
  pen.restore();
}
