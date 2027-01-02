import { box, cuts, dot, line, ring, shape } from '../../pen/marks.js';
import { TAU } from '../../pen/numbers.js';
import type { Pen } from '../../pen/pen.js';
import { CREAM, GOLD, INK, PAPER, WARM, YELLOW, YELLOW_LIGHT, YELLOW_RGB } from '../../pen/tones.js';
import type { Look } from '../look.js';

const DOOR = { x: 0, y: -58, radius: 31 } as const;

/** One small chest of money, its foot at x, y. */
function moneyChest(pen: Pen, x: number, y: number, size: number, thread: boolean): void {
  pen.save();
  pen.translate(x, y);
  pen.scale(size);
  shape(
    pen,
    [
      [-13, 1],
      [13, 1],
      [13, -10],
      [11.5, -15.5],
      [-11.5, -15.5],
      [-13, -10],
    ],
    INK,
    0.2,
    3,
  );
  box(pen, -11.4, -8.6, 22.8, 8.2, thread ? YELLOW : CREAM, 0.2);
  shape(
    pen,
    [
      [-11.4, -9.8],
      [11.4, -9.8],
      [10.4, -14],
      [-10.4, -14],
    ],
    thread ? GOLD : WARM[0],
    0.2,
    5,
  );
  box(pen, -7.4, -15, 1.9, 15, INK, 0);
  box(pen, 5.6, -15, 1.9, 15, INK, 0);
  box(pen, -2.3, -11, 4.6, 6.4, INK, 0);
  dot(pen, 0, -8, 0.9, thread ? YELLOW : CREAM);
  cuts(pen, thread ? YELLOW_LIGHT : PAPER, [[-10.6, -12.9, 20, 0.45]]);
  pen.restore();
}

/** What is inside: three chests and loose coin on the floor. */
function strongroom(pen: Pen, look: Look): void {
  const { x, y, radius } = DOOR;
  pen.save();
  pen.beginPath();
  pen.arc(x, y, radius, 0, TAU);
  pen.clip();
  box(pen, x - radius, y - radius, radius * 2, radius * 2, look.thread ? '#4A3B0C' : WARM[3], 0);
  if (look.thread) pen.glow(x + 6, y + 14, radius * 1.3, YELLOW_RGB, 0.5 + Math.sin(look.time * 2.1) * 0.05);
  const floor = y + radius * 0.7;
  moneyChest(pen, x - 8, floor, 1.12, look.thread);
  moneyChest(pen, x + 20, floor, 1.12, look.thread);
  moneyChest(pen, x + 5, floor - 18, 1.05, look.thread);
  for (let coin = 0; coin < 8; coin += 1)
    dot(pen, x - 18 + coin * 6 + (coin % 3), floor + 3 + (coin % 2) * 2, 1.8, look.thread ? YELLOW : CREAM);
  pen.restore();
}

/** The round steel door with its five-spoked wheel. It swings on its left edge. */
function steelDoor(pen: Pen, open: number, look: Look): void {
  const { x, y, radius } = DOOR;
  const width = Math.max(0.14, 1 - open * 0.86);
  pen.save();
  pen.translate(x - radius + radius * width - open * radius * 0.35, y);
  pen.scale(width, 1);
  dot(pen, 0, 0, radius + 1, WARM[1]);
  dot(pen, 0, 0, radius - 1.6, WARM[3]);
  for (let rivet = 0; rivet < 12; rivet += 1) {
    const turn = (rivet / 12) * TAU;
    dot(pen, Math.cos(turn) * (radius - 5), Math.sin(turn) * (radius - 5), 1.3, WARM[0]);
  }
  dot(pen, 0, 0, radius - 9.5, WARM[1]);
  dot(pen, 0, 0, radius - 11, INK);
  const wheel = (1 - open) * 5;
  for (let spoke = 0; spoke < 5; spoke += 1) {
    const turn = wheel + (spoke / 5) * TAU;
    const end = [Math.cos(turn) * (radius - 14), Math.sin(turn) * (radius - 14)] as const;
    line(pen, [[0, 0], end], WARM[0], 2.3);
    dot(pen, ...end, 2.4, WARM[0]);
  }
  dot(pen, 0, 0, 4, look.thread ? YELLOW : CREAM);
  pen.restore();
}

/** The door of the strongroom in its stone ring, shut or swung open on the money. */
export function vault(pen: Pen, look: Look): void {
  const { x, y, radius } = DOOR;
  const open = look.is('vault-open');
  dot(pen, x, y, radius + 5, WARM[1]);
  dot(pen, x, y, radius + 3, INK);
  if (open > 0) strongroom(pen, look);
  steelDoor(pen, open, look);
  if (open > 0) {
    ring(pen, x, y, radius + 4, 1, WARM[0]);
    // Two heavy hinges hold the door that stands aside.
    for (const up of [-16, 12]) box(pen, x - radius - 9, y + up, 9, 5, WARM[1], 0.2);
  }
}
