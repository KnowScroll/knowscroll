import { cuts, line } from '../../pen/marks.js';
import { mix, TAU } from '../../pen/numbers.js';
import type { Pen } from '../../pen/pen.js';
import { CREAM, INK, PAPER, WARM, YELLOW } from '../../pen/tones.js';
import { bodyColour, cutColour } from '../rim.js';
import type { DrawPiece, PieceLook } from '../look.js';
import { inked } from '../nature/edge.js';

interface Side {
  /** -1 the left half, 1 the right, which is its mirror. */
  readonly side: -1 | 1;
  /** How far it stands away from the middle. */
  readonly apart: number;
}

/** A short stretch of the skin, from the edge of the box to the half that stands in it: two rows of round heads. */
function skin(pen: Pen, { side, apart }: Side, { width, height, thread }: PieceLook): void {
  const from = side * (apart + width * 0.08);
  const to = side * (width / 2 - 1);
  const deep = Math.max(9, Math.min(height * 0.24, 30));
  const head = deep * 0.19;
  const count = Math.floor(Math.abs(to - from) / (head * 2.1));
  const middle = height * 0.06;
  for (let index = 0; index < count; index += 1) {
    const x = to - side * head * (1 + index * 2.1);
    for (const way of [-1, 1] as const) {
      line(
        pen,
        [
          [x, middle + way * (deep / 2 - head)],
          [x, middle + way * 1],
        ],
        INK,
        1.3,
      );
      pen.beginPath();
      pen.arc(x, middle + way * (deep / 2), head, 0, TAU);
      inked(pen, 1.6);
      pen.fill(thread ? CREAM : WARM[0]);
    }
  }
}

/** One half of the funnel: a wide lip at the top, a hollow side that draws in, and a stem that goes through the skin. */
function half(pen: Pen, { side, apart }: Side, { width, height, thread }: PieceLook): void {
  // An open half draws in a little, so that the pair never leaves the box.
  const reach = width * 0.9 - apart * 1.5;
  const x = (share: number): number => side * (apart + share * reach);
  const y = (share: number): number => share * (height - 6);
  pen.beginPath();
  pen.moveTo(x(0), y(-0.3));
  pen.quadraticCurveTo(x(0.16), y(-0.4), x(0.36), y(-0.48));
  pen.quadraticCurveTo(x(0.49), y(-0.5), x(0.45), y(-0.39));
  pen.bezierCurveTo(x(0.26), y(-0.26), x(0.19), y(-0.14), x(0.18), y(0.08));
  pen.lineTo(x(0.2), y(0.43));
  pen.quadraticCurveTo(x(0.2), y(0.49), x(0.12), y(0.48));
  pen.lineTo(x(0), y(0.46));
  pen.closePath();
  inked(pen, 2.4);
  pen.fill(bodyColour(thread));
  // A pale lining runs down the inner face: this is the wall of a way through.
  pen.beginPath();
  pen.moveTo(x(0.36), y(-0.44));
  pen.quadraticCurveTo(x(0.14), y(-0.34), x(0.045), y(-0.27));
  pen.lineTo(x(0.045), y(0.43));
  pen.stroke(cutColour(thread), Math.max(1.4, Math.min(3, width * 0.035)));
  cuts(
    pen,
    cutColour(thread),
    [-0.14, -0.04, 0.24, 0.34].map((level) => [Math.min(x(0.08), x(0.15)), y(level), reach * 0.07, 0.8, 0] as const),
  );
}

/** A channel in a skin: two halves that make one funnel. Open, a way leads through from top to bottom; shut, they touch. */
export const drawGate: DrawPiece = (pen, look) => {
  const { width, height, time, is, thread } = look;
  const open = is('open');
  const apart = mix(0, width * 0.14, open);
  if (open > 0.02) {
    pen.save();
    pen.fade(open);
    // What passes falls through the middle.
    for (let step = 0; step < 3; step += 1) {
      const fall = (((time * 0.5 + step / 3) % 1) + 1) % 1;
      pen.beginPath();
      pen.arc(0, mix(-height * 0.44, height * 0.44, fall), Math.max(2.2, Math.min(apart * 0.45, 6)), 0, TAU);
      inked(pen, 1.8);
      pen.fill(thread ? YELLOW : PAPER);
    }
    pen.restore();
  }
  for (const side of [-1, 1] as const) {
    skin(pen, { side, apart }, look);
    half(pen, { side, apart }, look);
  }
};
