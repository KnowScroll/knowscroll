import { cuts, dot } from '../pen/marks.js';
import { cutColour, edged } from './rim.js';
import type { DrawPiece } from './look.js';

/** A plate as wide as its box at the foot, and a rod from its middle to the top. */
export const drawPiston: DrawPiece = (pen, { width, height, thread, seed }) => {
  const plate = Math.min(height * 0.36, 34);
  const rod = Math.min(width * 0.14, 13);
  const foot = height / 2;
  edged(
    pen,
    [
      [-rod / 2, -foot],
      [rod / 2, -foot],
      [rod / 2, foot - plate + 2],
      [-rod / 2, foot - plate + 2],
    ],
    thread,
    seed,
  );
  edged(
    pen,
    [
      [-width / 2, foot - plate],
      [width / 2, foot - plate],
      [width / 2, foot],
      [-width / 2, foot],
    ],
    thread,
    seed + 1,
  );
  // Two rings run around the plate, and a pin holds the rod.
  cuts(pen, cutColour(thread), [
    [-width / 2 + 3, foot - plate * 0.7, width - 6, 1.6],
    [-width / 2 + 3, foot - plate * 0.32, width - 6, 1.6],
    [-rod / 4, -foot + 6, height - plate - 12, 1.1, Math.PI / 2],
  ]);
  dot(pen, 0, foot - plate - 5, Math.max(1.6, rod * 0.2), cutColour(thread));
};
