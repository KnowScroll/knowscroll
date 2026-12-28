import { dot } from '../../pen/marks.js';
import { clamp, TAU } from '../../pen/numbers.js';
import { INK, PAPER, YELLOW } from '../../pen/tones.js';
import type { DrawPiece } from '../look.js';

/** A thin dotted oval as large as its box: the way something goes round. The dots creep along it. */
export const drawPath: DrawPiece = (pen, { width, height, time, thread }) => {
  const wide = width / 2 - 3;
  const high = height / 2 - 3;
  // Ramanujan's measure of the way round, to set the dots evenly.
  const round = Math.PI * (3 * (wide + high) - Math.sqrt((3 * wide + high) * (wide + 3 * high)));
  const count = Math.round(clamp(round / 10, 10, 180));
  for (let index = 0; index < count; index += 1) {
    const angle = ((index + time * 0.25) / count) * TAU;
    const [x, y] = [Math.cos(angle) * wide, Math.sin(angle) * high];
    dot(pen, x, y, 2.8, thread ? INK : PAPER);
    dot(pen, x, y, 1.7, thread ? YELLOW : INK);
  }
};
