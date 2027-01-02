import { dot, line, ring } from '../../pen/marks.js';
import { TAU } from '../../pen/numbers.js';
import type { Pen } from '../../pen/pen.js';
import type { Tones } from '../../pen/tones.js';

export interface Tyre {
  readonly x: number;
  readonly y: number;
  readonly radius: number;
  /** How far it has turned, in radians. */
  readonly turn: number;
}

/** A wheel of the engine age: a black tyre, a pale disc with holes through it and a hub. */
export function tyre(pen: Pen, { x, y, radius, turn }: Tyre, { ink, paper, mid }: Tones): void {
  dot(pen, x, y, radius, ink);
  ring(pen, x, y, radius - 1, 0.6, mid);
  dot(pen, x, y, radius * 0.56, paper);
  ring(pen, x, y, radius * 0.56, 0.7, ink);
  for (let hole = 0; hole < 5; hole += 1) {
    const angle = turn + (hole / 5) * TAU;
    dot(pen, x + Math.cos(angle) * radius * 0.34, y + Math.sin(angle) * radius * 0.34, radius * 0.11, ink);
  }
  dot(pen, x, y, radius * 0.14, ink);
}

/** A spoked iron wheel with its tyre, as engines and early motors had. */
export function spoked(pen: Pen, { x, y, radius, turn }: Tyre, spokes: number, { ink, cut }: Tones): void {
  dot(pen, x, y, radius * 0.92, cut);
  ring(pen, x, y, radius - 1.4, 2.8, ink);
  for (let spoke = 0; spoke < spokes; spoke += 1) {
    const angle = turn + (spoke / spokes) * TAU;
    line(
      pen,
      [
        [x, y],
        [x + Math.cos(angle) * (radius - 2), y + Math.sin(angle) * (radius - 2)],
      ],
      ink,
      radius * 0.11,
    );
  }
  dot(pen, x, y, radius * 0.24, ink);
  dot(pen, x, y, radius * 0.08, cut);
}
