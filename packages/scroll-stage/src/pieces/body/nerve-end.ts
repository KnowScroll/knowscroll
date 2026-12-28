import { curve, line, type Spot } from '../../pen/marks.js';
import { mix, ramp } from '../../pen/numbers.js';
import type { Pen } from '../../pen/pen.js';
import { INK, PAPER, YELLOW } from '../../pen/tones.js';
import type { DrawPiece, PieceLook } from '../look.js';
import { pulse } from './pulse.js';
import { membrane, mitochondrion } from './wall.js';

/** The upper wall from the left end to the flat face at the right, as parts of the box. The lower is its mirror. */
const UPPER: readonly Spot[] = [
  [-0.5, -0.12],
  [-0.34, -0.11],
  [-0.2, -0.14],
  [-0.08, -0.32],
  [0.12, -0.44],
  [0.33, -0.43],
  [0.44, -0.33],
  [0.465, -0.18],
];

function outline({ width, height }: PieceLook): Spot[] {
  const upper = UPPER.map(([x, y]): Spot => [x * width, y * height]);
  const lower = upper.map(([x, y]): Spot => [x, -y]).reverse();
  return [...upper, ...lower];
}

/** How far the wall stands from the middle line at x. */
function halfAt(x: number, { width, height }: PieceLook): number {
  return mix(0.11, 0.42, ramp(-0.2 * width, 0.14 * width, x)) * height;
}

/** The threads that run down the nerve, and the small bodies that feed it. */
function insides(pen: Pen, { width, height }: PieceLook): void {
  for (const side of [-1, 1]) {
    line(
      pen,
      [
        [-width / 2, side * height * 0.04],
        [-width * 0.2, side * height * 0.045],
        [-width * 0.08, side * height * 0.1],
      ],
      INK,
      1,
      [9, 3],
    );
  }
  if (height < 60) return;
  mitochondrion(pen, -width * 0.02, -height * 0.23, -0.7, height * 0.07);
  mitochondrion(pen, -width * 0.01, height * 0.24, 0.6, height * 0.06);
}

/** The end of a nerve: it comes in from the left and swells to a knob with a flat face at the right. */
export const drawNerveEnd: DrawPiece = (pen, look) => {
  const { width, height, time, thread } = look;
  const spots = outline(look);
  pen.save();
  pen.fade(0.45);
  curve(pen, spots, false);
  pen.fill(thread ? YELLOW : PAPER);
  pen.restore();
  insides(pen, look);
  const road = { from: -width / 2 + 4, to: width * 0.34, half: (x: number) => halfAt(x, look) };
  pulse(pen, road, look.is('firing'), time + look.seed, thread);
  curve(pen, spots, false);
  membrane(pen, thread);
  // The face that lies against the next nerve is thick with the places where bags dock.
  line(
    pen,
    [
      [width * 0.447, -height * 0.19],
      [width * 0.447, height * 0.19],
    ],
    INK,
    2.6,
    [2.4, 3.4],
  );
};
