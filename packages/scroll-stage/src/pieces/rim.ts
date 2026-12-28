import { curve, shape, type Spot } from '../pen/marks.js';
import type { Pen } from '../pen/pen.js';
import { INK, PAPER, YELLOW } from '../pen/tones.js';

/** The pale edge around a dark part: with it a part can be told from whatever lies behind it, black too. */
export const RIM = 1.6;
export const bodyColour = (thread: boolean): string => (thread ? YELLOW : INK);
/** What is carved into a body: pale in black, and black in yellow. */
export const cutColour = (thread: boolean): string => (thread ? INK : '#CFC2A4');

/** A dark or yellow body with straight edges and its rim. */
export function edged(pen: Pen, spots: readonly Spot[], thread: boolean, seed = 1): void {
  pen.beginPath();
  spots.forEach((spot, index) => (index === 0 ? pen.moveTo(...spot) : pen.lineTo(...spot)));
  pen.closePath();
  pen.stroke(thread ? INK : PAPER, RIM * 2);
  shape(pen, spots, bodyColour(thread), 0.35, seed);
}

/** The same with round edges. */
export function rounded(pen: Pen, spots: readonly Spot[], thread: boolean): void {
  curve(pen, spots);
  pen.stroke(thread ? INK : PAPER, RIM * 2);
  curve(pen, spots);
  pen.fill(bodyColour(thread));
}

export const corners = (width: number, height: number): readonly Spot[] => [
  [-width / 2, -height / 2],
  [width / 2, -height / 2],
  [width / 2, height / 2],
  [-width / 2, height / 2],
];
