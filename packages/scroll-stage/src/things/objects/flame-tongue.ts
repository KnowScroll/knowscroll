import { blob } from '../../pen/marks.js';
import type { Pen } from '../../pen/pen.js';
import { CREAM, PAPER, YELLOW, YELLOW_LIGHT } from '../../pen/tones.js';
import type { Look } from '../look.js';

/** A tongue of fire from its root, flickering. */
export function tongue(pen: Pen, x: number, y: number, size: number, look: Look, seed: number): void {
  const flicker = Math.sin(look.time * 9 + seed * 2.3) * 0.14 + Math.sin(look.time * 5.3 + seed) * 0.1;
  const lean = Math.sin(look.time * 4 + seed * 1.7) * size * 0.14;
  const high = size * (1 + flicker);
  blob(
    pen,
    [
      [x - size * 0.3, y],
      [x - size * 0.24, y - high * 0.45],
      [x + lean, y - high],
      [x + size * 0.22, y - high * 0.42],
      [x + size * 0.3, y],
    ],
    look.thread ? YELLOW : CREAM,
  );
  blob(
    pen,
    [
      [x - size * 0.14, y],
      [x - size * 0.08, y - high * 0.3],
      [x + lean * 0.5, y - high * 0.55],
      [x + size * 0.12, y - high * 0.26],
      [x + size * 0.14, y],
    ],
    look.thread ? YELLOW_LIGHT : PAPER,
  );
}
