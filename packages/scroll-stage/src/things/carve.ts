import type { Spot } from '../pen/marks.js';
import type { Pen } from '../pen/pen.js';

/** A curved gouge that is widest in its middle: what a face, a hand or a fold of cloth is modelled with. */
export function sweep(pen: Pen, from: Spot, through: Spot, to: Spot, width: number, colour: string): void {
  const dx = to[0] - from[0];
  const dy = to[1] - from[1];
  const length = Math.hypot(dx, dy) || 1;
  const nx = (-dy / length) * width;
  const ny = (dx / length) * width;
  // The control point that carries the curve through `through`.
  const cx = 2 * through[0] - (from[0] + to[0]) / 2;
  const cy = 2 * through[1] - (from[1] + to[1]) / 2;
  pen.beginPath();
  pen.moveTo(...from);
  pen.quadraticCurveTo(cx + nx, cy + ny, ...to);
  pen.quadraticCurveTo(cx - nx, cy - ny, ...from);
  pen.fill(colour);
}

export type Sweep = readonly [from: Spot, through: Spot, to: Spot, width: number];

export function sweeps(pen: Pen, colour: string, marks: readonly Sweep[]): void {
  for (const [from, through, to, width] of marks) sweep(pen, from, through, to, width, colour);
}
