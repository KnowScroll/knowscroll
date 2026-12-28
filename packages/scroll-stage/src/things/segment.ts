import { line, type Spot } from '../pen/marks.js';
import type { Pen } from '../pen/pen.js';

/** One straight stroke. The formatter gives a list of points a line each, which buries a drawing of many short strokes. */
export function segment(pen: Pen, from: Spot, to: Spot, colour: string, width: number): void {
  line(pen, [from, to], colour, width);
}
