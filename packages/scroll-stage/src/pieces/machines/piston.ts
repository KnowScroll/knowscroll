import { cuts, type Spot } from '../../pen/marks.js';
import type { DrawPiece } from '../look.js';
import { bodyColour, cutColour, edged } from '../rim.js';
import { circle, pierced } from './metal.js';

const rect = (half: number, top: number, foot: number): readonly Spot[] => [
  [-half, top],
  [half, top],
  [half, foot],
  [-half, foot],
];

/** A wide flat head with two packing rings round it, and a thin rod that rises to the pin hole at its top. */
export const drawPiston: DrawPiece = (pen, { width, height, thread, seed }) => {
  const head = Math.max(16, Math.min(height * 0.44, width * 0.46, 56));
  const rod = Math.max(3.4, Math.min(width * 0.075, 8));
  const [foot, top] = [height / 2, -height / 2];
  const eye = Math.max(rod * 1.05, Math.min(height * 0.085, 9));
  const crown = foot - head;
  const half = width / 2 - 4;
  edged(pen, rect(rod / 2, top + eye * 1.6, crown + 2), thread, seed);
  pierced(pen, circle(0, top + eye + 1, eye), [circle(0, top + eye + 1, eye * 0.5)], thread);
  // The boss where the rod enters the head.
  edged(
    pen,
    [
      [-rod * 0.9, crown - Math.min(5, head * 0.16)],
      [rod * 0.9, crown - Math.min(5, head * 0.16)],
      [rod * 1.6, crown + 1],
      [-rod * 1.6, crown + 1],
    ],
    thread,
    seed + 2,
  );
  edged(pen, rect(half, crown, foot - 1), thread, seed + 1);
  // Two pale rings lie in their grooves and stand a little proud of the head on both sides.
  const thick = Math.max(2.8, head * 0.17);
  for (const share of [0.16, 0.48]) {
    const y = crown + head * share;
    pen.beginPath();
    pen.rect(-half - 3, y, half * 2 + 6, thick);
    pen.fill(cutColour(thread));
    pen.stroke(bodyColour(thread), 1.2);
  }
  cuts(pen, cutColour(thread), [
    [-half + 3, crown + head * 0.86, half * 2 - 6, 0.9],
    [-rod * 0.16, top + eye * 2.6, Math.max(0, height - head - eye * 3.4), 0.8, Math.PI / 2],
  ]);
};
