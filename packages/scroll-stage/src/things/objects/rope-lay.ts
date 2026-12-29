import { dot, line, type Spot } from '../../pen/marks.js';
import type { Pen } from '../../pen/pen.js';
import { INK, PAPER, WARM } from '../../pen/tones.js';
import { cord, type Stuff } from '../kit.js';

const THICK = 6;

/** A length of laid rope along `spots`: a dark edge, its body, and the twist of its strands. */
export function length(pen: Pen, spots: readonly Spot[], stuff: Stuff, thick = THICK): void {
  cord(pen, spots, INK, thick + 2.2);
  cord(pen, spots, stuff.thread ? stuff.body : INK, thick);
  // The strands: short pale slashes across it at even steps.
  const mark = stuff.thread ? INK : WARM[1];
  for (let index = 1; index < spots.length; index += 1) {
    const [ax, ay] = spots[index - 1]!;
    const [bx, by] = spots[index]!;
    const run = Math.hypot(bx - ax, by - ay);
    const [dx, dy] = [(bx - ax) / run, (by - ay) / run];
    for (let step = 2; step < run; step += 4.2) {
      const [x, y] = [ax + dx * step, ay + dy * step];
      line(
        pen,
        [
          [x - dx * 1.4 + dy * thick * 0.34, y - dy * 1.4 - dx * thick * 0.34],
          [x + dx * 1.4 - dy * thick * 0.34, y + dy * 1.4 + dx * thick * 0.34],
        ],
        mark,
        0.9,
      );
    }
  }
}

/** The bound end of a rope, with a few fibres coming out of it. */
export function whip(pen: Pen, [x, y]: Spot, angle: number, stuff: Stuff, frayed = false): void {
  const [dx, dy] = [Math.cos(angle), Math.sin(angle)];
  if (frayed) {
    for (const spread of [-0.7, -0.3, 0.05, 0.4, 0.8]) {
      const reach = 8 + Math.abs(spread) * 3;
      cord(
        pen,
        [
          [x, y],
          [x + Math.cos(angle + spread * 0.6) * reach * 0.6, y + Math.sin(angle + spread * 0.6) * reach * 0.6],
          [x + Math.cos(angle + spread) * reach, y + Math.sin(angle + spread) * reach],
        ],
        stuff.thread ? stuff.mid : INK,
        1.2,
      );
    }
    return;
  }
  line(
    pen,
    [
      [x - dx * 3 - dy * 4, y - dy * 3 + dx * 4],
      [x - dx * 3 + dy * 4, y - dy * 3 - dx * 4],
    ],
    stuff.thread ? INK : PAPER,
    1.6,
  );
  dot(pen, x + dx * 1.4, y + dy * 1.4, 2, stuff.thread ? stuff.body : INK);
}
