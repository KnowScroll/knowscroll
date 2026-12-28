import { curve, cuts, dot, ring } from '../pen/marks.js';
import { TAU } from '../pen/numbers.js';
import type { Pen } from '../pen/pen.js';
import type { Tones } from '../pen/tones.js';

export interface Wheel {
  readonly x: number;
  readonly y: number;
  readonly radius: number;
  /** How far it has turned, in radians. */
  readonly turn: number;
  readonly spokes: number;
}

/** A wooden wheel: an iron tyre, a felloe, spokes that are thicker at the hub, and a hub with its axle pin. */
export function drawWheel(pen: Pen, { x, y, radius, turn, spokes }: Wheel, tones: Tones): void {
  ring(pen, x, y, radius - 1.15, 2.3, tones.ink);
  for (let index = 0; index < spokes; index += 1) {
    const angle = turn + (index / spokes) * TAU;
    const cos = Math.cos(angle);
    const sin = Math.sin(angle);
    curve(pen, [
      [x - sin * 1.2, y + cos * 1.2],
      [x + cos * (radius - 1.4) - sin * 0.5, y + sin * (radius - 1.4) + cos * 0.5],
      [x + cos * (radius - 1.4) + sin * 0.5, y + sin * (radius - 1.4) - cos * 0.5],
      [x + sin * 1.2, y - cos * 1.2],
    ]);
    pen.fill(tones.ink);
  }
  // Two short lights on the tyre stay where the light is, while the spokes turn under them.
  pen.beginPath();
  pen.arc(x, y, radius - 0.75, -2.5, -1.5);
  pen.stroke(tones.cut, 0.45);
  dot(pen, x, y, 2.7, tones.ink);
  ring(pen, x, y, 1.7, 0.45, tones.cut);
  dot(pen, x, y, 0.75, tones.cut);
  cuts(pen, tones.cut, [[x + Math.cos(turn) * 2.9, y + Math.sin(turn) * 2.9, 2, 0.35, turn]]);
}
