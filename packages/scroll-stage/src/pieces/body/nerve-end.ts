import type { Spot } from '../../pen/marks.js';
import type { Pen } from '../../pen/pen.js';
import type { DrawPiece, PieceLook } from '../look.js';
import { core, firing, flesh, pocket } from './nerve-parts.js';
import { mitochondrion } from './wall.js';

/** A thin arm from the left that flares, hollow-sided, into a broad foot with a flat sole at the right. */
function foot(pen: Pen, { width, height }: PieceLook): void {
  const [left, sole] = [-width / 2, width / 2 - 4];
  const [arm, broad] = [height * 0.1, height / 2 - 4];
  pen.beginPath();
  pen.moveTo(left, -arm);
  pen.lineTo(-width * 0.12, -arm);
  pen.bezierCurveTo(width * 0.14, -arm, width * 0.12, -broad, width * 0.28, -broad);
  pen.lineTo(sole - 6, -broad);
  pen.quadraticCurveTo(sole, -broad, sole, -broad + 7);
  pen.lineTo(sole, broad - 7);
  pen.quadraticCurveTo(sole, broad, sole - 6, broad);
  pen.lineTo(width * 0.28, broad);
  pen.bezierCurveTo(width * 0.12, broad, width * 0.14, arm, -width * 0.12, arm);
  pen.lineTo(left, arm);
  pen.closePath();
}

/** The end of a nerve: its arm comes in from the edge and swells into a foot full of pockets. */
export const drawNerveEnd: DrawPiece = (pen, look) => {
  const { width, height, thread } = look;
  flesh(pen, () => foot(pen, look), thread);
  core(pen, -width / 2 + 2, -width * 0.06);
  const size = Math.min(height * 0.1, width * 0.075);
  for (const y of [-0.24, 0, 0.24]) pocket(pen, width * 0.34, y * height, size);
  mitochondrion(pen, width * 0.14, height * 0.06, -0.5, Math.min(height * 0.14, width * 0.09));
  const [broad, sole] = [height / 2 - 4, width / 2 - 4];
  const glows: readonly Spot[] = [
    [width * 0.3, -broad],
    [sole, 0],
    [width * 0.3, broad],
  ];
  const arm = { from: -width / 2 + 6, to: width * 0.02, half: height * 0.1 };
  firing(pen, () => foot(pen, look), glows, arm, look);
};
