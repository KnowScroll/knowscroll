import { curve, type Spot } from '../../pen/marks.js';
import type { Pen } from '../../pen/pen.js';
import { INK, PAPER } from '../../pen/tones.js';
import { RIM } from '../rim.js';

/**
 * Strokes the current path with a pale edge under the ink, so that the line can be told from all four sheets, the
 * night one too.
 */
export function inked(pen: Pen, width: number, colour = INK, edge = PAPER): void {
  pen.stroke(edge, width + RIM * 2);
  pen.stroke(colour, width);
}

/** A round body with its edge. The fill comes last, so that only the outer half of the line is left to see. */
export function body(pen: Pen, spots: readonly Spot[], colour: string, width = 2.4): void {
  curve(pen, spots);
  inked(pen, width);
  pen.fill(colour);
}

export function disc(pen: Pen, x: number, y: number, radius: number, colour: string, width = 2.4): void {
  pen.beginPath();
  pen.arc(x, y, radius, 0, Math.PI * 2);
  inked(pen, width);
  pen.fill(colour);
}
