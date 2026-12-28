import { blob, curve, line, type Spot } from '../../pen/marks.js';
import type { Pen } from '../../pen/pen.js';
import { INK, PAPER, WARM } from '../../pen/tones.js';
import { cord } from '../kit.js';

/** The body of a glass vessel: pale enough to see through, with a strong black edge. */
export function glassBody(pen: Pen, spots: readonly Spot[]): void {
  blob(pen, spots, WARM[0]);
  curve(pen, spots);
  pen.stroke(INK, 1.8);
}

/** Draws what is inside a vessel: everything until `draw` returns stays within its walls. */
export function within(pen: Pen, spots: readonly Spot[], draw: () => void): void {
  pen.save();
  curve(pen, spots);
  pen.clip();
  draw();
  pen.restore();
}

/** The long lights down a curved glass, which go on top of everything. */
export function glints(pen: Pen, x: number, top: number, bottom: number): void {
  cord(
    pen,
    [
      [x, bottom],
      [x - 0.6, (top + bottom) / 2],
      [x, top],
    ],
    PAPER,
    2,
  );
  line(
    pen,
    [
      [x + 3.6, top + 1],
      [x + 3.4, top + (bottom - top) * 0.3],
    ],
    PAPER,
    1,
  );
}
