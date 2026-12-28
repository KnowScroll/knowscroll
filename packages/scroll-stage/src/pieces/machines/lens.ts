import type { Spot } from '../../pen/marks.js';
import { INK, PAPER, YELLOW } from '../../pen/tones.js';
import type { Pen } from '../../pen/pen.js';
import type { DrawPiece } from '../look.js';
import { edged, RIM } from '../rim.js';

/** The two curved faces of the glass, from the upper edge to the lower. */
function glass(pen: Pen, half: number, high: number): void {
  pen.beginPath();
  pen.moveTo(0, -high);
  pen.bezierCurveTo(half * 1.34, -high * 0.5, half * 1.34, high * 0.5, 0, high);
  pen.bezierCurveTo(-half * 1.34, high * 0.5, -half * 1.34, -high * 0.5, 0, -high);
  pen.closePath();
}

/** A lens seen from the side, held by a clasp at its top and its foot. One sees through it. */
export const drawLens: DrawPiece = (pen, { width, height, thread, seed }) => {
  const half = width / 2 - RIM;
  const clasp = Math.max(1.6, height * 0.055);
  const high = height / 2 - RIM - clasp * 0.5;
  glass(pen, half, high);
  pen.fill(thread ? 'rgba(255,216,58,.45)' : 'rgba(250,246,232,.34)');
  // A dark edge with a pale one inside it reads on every ground.
  pen.stroke(INK, 3.4);
  glass(pen, half, high);
  pen.stroke(thread ? YELLOW : PAPER, 1.3);
  if (half > 5) {
    pen.beginPath();
    pen.moveTo(-half * 0.1, -high * 0.76);
    pen.quadraticCurveTo(-half * 0.8, -high * 0.3, -half * 0.66, high * 0.24);
    pen.stroke(PAPER, Math.min(2.6, half * 0.16));
    pen.beginPath();
    pen.moveTo(half * 0.5, high * 0.3);
    pen.quadraticCurveTo(half * 0.46, high * 0.55, half * 0.2, high * 0.7);
    pen.stroke(PAPER, Math.min(1.4, half * 0.1));
  }
  const grip = Math.max(2, width * 0.24);
  for (const way of [-1, 1] as const) {
    const [edge, inner] = [way * (height / 2 - RIM), way * (height / 2 - RIM - clasp)];
    edged(
      pen,
      [
        [-grip, inner],
        [-grip * 0.7, edge],
        [grip * 0.7, edge],
        [grip, inner],
      ] as readonly Spot[],
      thread,
      seed + way,
    );
  }
};
