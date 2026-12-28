import { cuts, gouge, line, shape } from '../pen/marks.js';
import { chance } from '../pen/numbers.js';
import type { Pen } from '../pen/pen.js';
import { CREAM, EMBER_RGB, INK, PAPER, YELLOW, YELLOW_RGB } from '../pen/tones.js';
import type { DrawThing } from './look.js';

/** The nucleus. It flies to the right, so its tails stream to the left. */
const HEAD = [58, -32] as const;

/** One lock of the great tail: broad by the head, drawn out to a fine curling end. */
function lockPath(pen: Pen, [endX, endY]: readonly [number, number], lift: number, broad: number): void {
  const [x, y] = HEAD;
  pen.beginPath();
  pen.moveTo(x, y - broad);
  pen.bezierCurveTo(x - 44, y - broad + lift * 0.2, endX + 48, endY + lift, endX, endY);
  pen.bezierCurveTo(endX + 50, endY + lift + broad * 0.9, x - 40, y + broad + lift * 0.2, x, y + broad);
  pen.closePath();
}

/** Where each lock ends, how it bows on the way, and how broad it starts. */
const LOCKS = [
  [-80, -63, -7, 11],
  [-76, -7, 4, 11],
  [-84, -48, -4, 14],
  [-83, -21, -1, 13],
  [-54, -35, -3, 15],
] as const;

/** The broad tail of dust, streaming in locks that bend away behind, with the grain of the dust cut into it. */
function dustTail(pen: Pen, time: number, colour: string): void {
  const sway = (index: number): number => Math.sin(time * 1.4 + index * 1.9) * 2.6;
  const [x, y] = HEAD;
  // All the edges first and then all the fills, so that the locks join into one shape.
  for (const painted of ['edge', 'fill'] as const) {
    LOCKS.forEach(([endX, endY, lift, broad], index) => {
      lockPath(pen, [endX, endY + sway(index)], lift, broad);
      if (painted === 'edge') pen.stroke(INK, 4.6);
      else pen.fill(colour);
    });
  }
  // The line down the middle of each lock, and streaks of dust that run back.
  pen.beginPath();
  LOCKS.forEach(([endX, endY, lift], index) => {
    pen.moveTo(x - 20, y + (endY - y) * 0.08);
    pen.quadraticCurveTo((x + endX) / 2, (y + endY) / 2 + lift, endX + 18, endY + sway(index) + lift * 0.3 + 1);
  });
  pen.stroke(INK, 0.9, [22, 4, 9, 5]);
  pen.beginPath();
  for (let streak = 0; streak < 24; streak += 1) {
    const side = chance(streak + 40) * 2 - 1;
    const flow = (((time * 0.22 + chance(streak)) % 1) + 1) % 1;
    const back = 16 + flow * 88;
    const long = (8 + chance(streak + 7) * 14) * (1 - flow * 0.4);
    gouge(pen, x - back, y + side * (6 + back * 0.12) - back * 0.03, long, 0.8, Math.PI + 0.02 + side * 0.14);
  }
  pen.fill(INK);
}

/** The thin straight tail of gas, blown directly away from the sun. */
function gasTail(pen: Pen, time: number, colour: string): void {
  const [x, y] = HEAD;
  for (const [dy, long, width] of [
    [27, 138, 1.5],
    [18, 104, 0.9],
  ] as const) {
    const sway = Math.sin(time * 2 + dy) * 1.6;
    line(
      pen,
      [
        [x - 4, y + 8],
        [x - long, y + dy + sway],
      ],
      INK,
      width + 2,
    );
    line(
      pen,
      [
        [x - 4, y + 8],
        [x - long, y + dy + sway],
      ],
      colour,
      width,
    );
  }
}

function head(pen: Pen, colour: string): void {
  const [x, y] = HEAD;
  pen.beginPath();
  pen.arc(x, y, 16, 0, Math.PI * 2);
  pen.stroke(INK, 2.4);
  pen.fill(colour);
  for (const [radius, from] of [
    [12.6, -1.9],
    [9.4, -1.5],
  ] as const) {
    pen.beginPath();
    pen.arc(x, y, radius, from, from + 3.2);
    pen.stroke(INK, 0.8, [7, 3, 3, 3]);
  }
  // The lump of rock and ice at its heart.
  shape(
    pen,
    [
      [x - 6, y - 2],
      [x - 2, y - 6.6],
      [x + 5, y - 5],
      [x + 7.4, y + 1],
      [x + 2, y + 6.4],
      [x - 4.6, y + 4.6],
    ],
    INK,
    0.7,
    5,
  );
  cuts(pen, PAPER, [
    [x - 2.6, y - 4.4, 7, 0.8, 0.3],
    [x - 3.4, y - 0.4, 4, 0.6, 0.6],
  ]);
}

/** A comet: a bright head with a rock in it, a great tail of dust and a thin one of gas. */
export const comet: DrawThing = (pen, look) => {
  const { time, thread } = look;
  const colour = thread ? YELLOW : CREAM;
  pen.save();
  pen.translate(0, Math.sin(time * 0.9 + look.seed) * 1.2);
  pen.glow(HEAD[0], HEAD[1], 46, thread ? YELLOW_RGB : EMBER_RGB, thread ? 0.85 : 0.45);
  gasTail(pen, time, colour);
  dustTail(pen, time, colour);
  head(pen, colour);
  pen.restore();
};
