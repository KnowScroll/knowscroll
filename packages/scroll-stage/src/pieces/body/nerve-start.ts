import { curve, dot, line, type Spot } from '../../pen/marks.js';
import { clamp, mix, ramp } from '../../pen/numbers.js';
import type { Pen } from '../../pen/pen.js';
import { INK, PAPER, WARM, YELLOW } from '../../pen/tones.js';
import type { DrawPiece, PieceLook } from '../look.js';
import { disc, inked } from '../nature/edge.js';
import { pulse } from './pulse.js';
import { membrane } from './wall.js';

/** The wall from the end of the arm, over the cup at the left and back, as parts of the box. */
const WALL: readonly Spot[] = [
  [0.5, -0.1],
  [0.3, -0.11],
  [0.14, -0.15],
  [0.01, -0.33],
  [-0.2, -0.45],
  [-0.42, -0.46],
  [-0.475, -0.37],
  [-0.38, -0.27],
  [-0.3, -0.12],
  [-0.285, 0],
  [-0.3, 0.12],
  [-0.38, 0.27],
  [-0.475, 0.37],
  [-0.42, 0.46],
  [-0.2, 0.45],
  [0.01, 0.33],
  [0.14, 0.15],
  [0.3, 0.11],
  [0.5, 0.1],
];

/** The little cups on the face that faces left, which catch what comes across. */
function catchers(pen: Pen, { width, height }: PieceLook): void {
  const size = clamp(height * 0.055, 2.6, 7);
  for (const [x, y, turn] of [
    [-0.36, -0.25, 0.75],
    [-0.295, -0.09, 0.2],
    [-0.295, 0.09, -0.2],
    [-0.36, 0.25, -0.75],
  ] as const) {
    pen.save();
    pen.translate(x * width - 2, y * height);
    pen.rotate(turn);
    curve(
      pen,
      [
        [-size, -size * 0.85],
        [-size * 0.15, -size * 0.55],
        [0, 0],
        [-size * 0.15, size * 0.55],
        [-size, size * 0.85],
      ],
      false,
    );
    inked(pen, 2);
    pen.restore();
  }
}

function kernel(pen: Pen, { width, height, thread }: PieceLook): void {
  const radius = height * 0.13;
  disc(pen, -width * 0.09, 0, radius, thread ? YELLOW : WARM[2], 2);
  dot(pen, -width * 0.08, -radius * 0.16, Math.max(1.6, radius * 0.3), INK);
  line(
    pen,
    [
      [width * 0.04, -height * 0.02],
      [width * 0.5, -height * 0.025],
    ],
    INK,
    1,
    [9, 3],
  );
}

/** The next nerve: a cup at the left that catches, and an arm that goes off to the right. */
export const drawNerveStart: DrawPiece = (pen, look) => {
  const { width, height, time, thread } = look;
  const spots = WALL.map(([x, y]): Spot => [x * width, y * height]);
  pen.save();
  pen.fade(0.45);
  curve(pen, spots, false);
  pen.fill(thread ? YELLOW : PAPER);
  pen.restore();
  kernel(pen, look);
  const road = {
    from: -width * 0.22,
    to: width / 2 - 4,
    half: (x: number) => mix(0.36, 0.1, ramp(-0.08 * width, 0.22 * width, x)) * height,
  };
  pulse(pen, road, look.is('firing'), time + look.seed, thread);
  curve(pen, spots, false);
  membrane(pen, thread);
  catchers(pen, look);
};
