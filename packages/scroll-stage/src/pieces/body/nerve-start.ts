import { line, type Spot } from '../../pen/marks.js';
import { clamp } from '../../pen/numbers.js';
import type { Pen } from '../../pen/pen.js';
import { INK, PAPER } from '../../pen/tones.js';
import type { DrawPiece, PieceLook } from '../look.js';
import { core, firing, flesh } from './nerve-parts.js';
import { mitochondrion } from './wall.js';

/** A shallow cup that faces left, drawn out at its back into an arm that leaves at the right. */
function cup(pen: Pen, { width, height }: PieceLook): void {
  const [lip, right] = [-width / 2 + width * 0.09, width / 2];
  const [arm, broad] = [height * 0.1, height / 2 - 4];
  pen.beginPath();
  pen.moveTo(lip, -broad);
  pen.bezierCurveTo(-width * 0.06, -broad, -width * 0.08, -arm, width * 0.14, -arm);
  pen.lineTo(right, -arm);
  pen.lineTo(right, arm);
  pen.lineTo(width * 0.14, arm);
  pen.bezierCurveTo(-width * 0.08, arm, -width * 0.06, broad, lip, broad);
  // The hollow of the cup.
  pen.bezierCurveTo(-width * 0.2, broad * 0.6, -width * 0.2, -broad * 0.6, lip, -broad);
  pen.closePath();
}

/** The short stubs on the face of the cup, each with a little fork that catches what comes across. */
function receivers(pen: Pen, { width, height }: PieceLook): void {
  const size = clamp(height * 0.075, 3, 9);
  const lip = -width / 2 + width * 0.09;
  for (const [y, inward] of [
    [-0.27, 0.105],
    [-0.09, 0.152],
    [0.09, 0.152],
    [0.27, 0.105],
  ] as const) {
    const base: Spot = [lip + width * inward, y * height];
    const neck: Spot = [base[0] - size, base[1]];
    for (const [colour, extra] of [
      [PAPER, 2.4],
      [INK, 0],
    ] as const) {
      line(pen, [base, neck], colour, 2.6 + extra);
      line(
        pen,
        [[neck[0] - size * 0.6, neck[1] - size * 0.7], neck, [neck[0] - size * 0.6, neck[1] + size * 0.7]],
        colour,
        2.4 + extra,
      );
    }
  }
}

/** The next nerve: a cup at the left that catches, and an arm that goes off to the right. */
export const drawNerveStart: DrawPiece = (pen, look) => {
  const { width, height, thread } = look;
  flesh(pen, () => cup(pen, look), thread);
  receivers(pen, look);
  core(pen, width * 0.04, width / 2 - 2);
  mitochondrion(pen, -width * 0.1, 0, 1.45, Math.min(height * 0.15, width * 0.1));
  const [lip, broad] = [-width / 2 + width * 0.09, height / 2 - 4];
  const glows: readonly Spot[] = [
    [lip, -broad],
    [-width * 0.25, 0],
    [lip, broad],
  ];
  const arm = { from: width * 0.1, to: width / 2 - 8, half: height * 0.1 };
  firing(pen, () => cup(pen, look), glows, arm, look);
};
