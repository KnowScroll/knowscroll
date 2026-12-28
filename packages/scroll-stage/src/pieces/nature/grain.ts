import { dot } from '../../pen/marks.js';
import type { Pen } from '../../pen/pen.js';
import { INK, PAPER, YELLOW } from '../../pen/tones.js';
import { RIM } from '../rim.js';

/**
 * One grain of what is too small to see: a black bead in a pale edge with a cut of light, or a yellow one in a black
 * edge when it is the thread.
 */
export function grain(pen: Pen, x: number, y: number, radius: number, thread: boolean): void {
  dot(pen, x, y, radius + RIM, thread ? INK : PAPER);
  dot(pen, x, y, radius, thread ? YELLOW : INK);
  pen.beginPath();
  pen.arc(x, y, radius * 0.56, Math.PI * 0.95, Math.PI * 1.6);
  pen.stroke(PAPER, Math.max(0.8, radius * 0.24));
}
