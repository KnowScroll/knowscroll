import { blob, cuts, curve, dot, line, outline, shape, type Spot } from '../../pen/marks.js';
import { chance } from '../../pen/numbers.js';
import type { Pen } from '../../pen/pen.js';
import { CREAM, WARM, YELLOW } from '../../pen/tones.js';
import type { Look } from '../look.js';
import { tyre } from './tyre.js';

const NOSE: readonly Spot[] = [
  [3, -54],
  [66, -54],
  [92, -48],
  [112, -36],
  [124, -20],
  [122, -14],
  [108, -11],
  [3, -11],
];
const COACH: readonly Spot[] = [
  [-124, -51],
  [-121, -54],
  [-4, -54],
  [-1, -51],
  [-1, -11],
  [-124, -11],
];

function bogie(pen: Pen, x: number, turn: number, { tones }: Look): void {
  shape(
    pen,
    [
      [x - 15, -13],
      [x + 15, -13],
      [x + 12, -7],
      [x - 12, -7],
    ],
    tones.ink,
    0,
  );
  for (const side of [-8, 8]) tyre(pen, { x: x + side, y: -5.4, radius: 5.4, turn }, tones);
}

/** The pale sides of a car, and the stripe along its skirt from `left` to `right`. */
function sides(pen: Pen, [left, right]: readonly [number, number], { tones, thread }: Look): void {
  pen.fill(tones.paper);
  pen.stroke(tones.ink, 1.8);
  line(
    pen,
    [
      [left, -21],
      [right, -21],
    ],
    thread ? YELLOW : tones.ink,
    4,
  );
  line(
    pen,
    [
      [left, -16],
      [right - 6, -16],
    ],
    tones.mid,
    1,
  );
}

function windows(pen: Pen, from: number, count: number, { tones, thread }: Look): void {
  for (let window = 0; window < count; window += 1) {
    const x = from + window * 13;
    blob(
      pen,
      [
        [x, -44],
        [x + 5, -45],
        [x + 10, -44],
        [x + 10, -33],
        [x + 5, -32],
        [x, -33],
      ],
      tones.ink,
    );
    line(
      pen,
      [
        [x + 1.6, -42],
        [x + 5, -43],
      ],
      tones.paper,
      0.9,
    );
    // Someone sits at one window here and there.
    if (chance(x + 7) > 0.55) dot(pen, x + 5.4, -36.6, 2, thread ? YELLOW : tones.mid);
  }
}

/** A fast electric train: a long sloping nose and coaches close behind it. */
export function modernTrain(pen: Pen, turn: number, going: number, look: Look): void {
  const { ink } = look.tones;
  pen.save();
  pen.translate(0, Math.sin(look.time * 18) * 0.35 * going);
  // The wire it draws its power from, met by the arm on its roof.
  line(
    pen,
    [
      [-42, -54],
      [-32, -63],
      [-46, -71],
    ],
    ink,
    1.4,
  );
  line(
    pen,
    [
      [-58, -72],
      [-34, -72],
    ],
    ink,
    1.8,
  );
  outline(pen, COACH, 0);
  sides(pen, [-122, -3], look);
  curve(pen, NOSE);
  sides(pen, [5, 120], look);
  windows(pen, -118, 9, look);
  windows(pen, 10, 5, look);
  // The driver's screen, swept back along the nose.
  blob(
    pen,
    [
      [79, -48],
      [93, -44],
      [108, -34],
      [98, -33],
      [86, -36],
      [77, -37],
    ],
    ink,
  );
  cuts(pen, CREAM, [[83, -45, 18, 0.9, 0.5]]);
  dot(pen, 119, -18, 2.2, look.thread ? YELLOW : ink);
  line(
    pen,
    [
      [-2, -52],
      [3, -52],
      [3, -13],
      [-2, -13],
    ],
    WARM[2],
    2,
  );
  for (const x of [72, 98])
    line(
      pen,
      [
        [x - 8, -11],
        [x + 8, -11],
      ],
      ink,
      1.4,
    );
  pen.restore();
  for (const x of [-102, -22, 24, 90]) bogie(pen, x, turn, look);
  // Streaks of air left behind.
  if (going > 0.02) {
    pen.save();
    pen.fade(going);
    for (let streak = 0; streak < 6; streak += 1) {
      const age = (((look.time * 1.6 + chance(streak)) % 1) + 1) % 1;
      const x = 110 - age * 220;
      line(
        pen,
        [
          [x, -58 - chance(streak + 2) * 14],
          [x - 18 - chance(streak) * 14, -58 - chance(streak + 2) * 14],
        ],
        ink,
        0.9,
      );
    }
    pen.restore();
  }
}
