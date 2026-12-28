import { cuts, type Spot } from '../../pen/marks.js';
import type { DrawPiece } from '../look.js';
import { cutColour, edged } from '../rim.js';
import { circle, pierced, pin } from './metal.js';

/** A plate as wide as its box at the foot, and a rod that rises from it to an eye at the top. */
export const drawPiston: DrawPiece = (pen, { width, height, thread, seed }) => {
  const plate = Math.min(height * 0.42, Math.max(22, width * 0.34), 40);
  const rod = Math.min(width * 0.14, 12);
  const [foot, top] = [height / 2, -height / 2];
  const eye = Math.min(rod * 0.95, height * 0.1);
  edged(
    pen,
    [
      [-rod / 2, top + eye * 1.5],
      [rod / 2, top + eye * 1.5],
      [rod / 2, foot - plate + 2],
      [-rod / 2, foot - plate + 2],
    ],
    thread,
    seed,
  );
  pierced(pen, circle(0, top + eye, eye), [circle(0, top + eye, eye * 0.45)], thread);
  // The crown is a little rounded at its corners, so that it can be told from a block.
  const round = Math.min(4, plate * 0.2);
  const half = width / 2 - 0.8;
  const head: readonly Spot[] = [
    [-half, foot - plate + round],
    [-half + round, foot - plate],
    [half - round, foot - plate],
    [half, foot - plate + round],
    [half, foot],
    [-half, foot],
  ];
  edged(pen, head, thread, seed + 1);
  // Three rings run round it in their grooves, and light falls down the left of the rod.
  const ink = cutColour(thread);
  cuts(pen, ink, [
    [-half + 2, foot - plate * 0.76, half * 2 - 4, 1.5],
    [-half + 2, foot - plate * 0.56, half * 2 - 4, 1.5],
    [-half + 2, foot - plate * 0.18, half * 2 - 4, 1.1],
    [-rod * 0.2, top + eye * 2.4, Math.max(0, height - plate - eye * 3), 1.1, Math.PI / 2],
  ]);
  pin(pen, 0, foot - plate * 0.37, Math.min(plate * 0.15, 5), thread);
  // The collar that holds the rod in the crown.
  edged(
    pen,
    [
      [-rod * 0.9, foot - plate - Math.min(6, plate * 0.2)],
      [rod * 0.9, foot - plate - Math.min(6, plate * 0.2)],
      [rod * 1.1, foot - plate + 1],
      [-rod * 1.1, foot - plate + 1],
    ],
    thread,
    seed + 2,
  );
};
