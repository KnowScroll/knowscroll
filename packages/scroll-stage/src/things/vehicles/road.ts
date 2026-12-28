import { blob, dot, line, smoke } from '../../pen/marks.js';
import { chance } from '../../pen/numbers.js';
import type { Pen } from '../../pen/pen.js';
import { WARM } from '../../pen/tones.js';
import type { Look } from '../look.js';

/** Head and shoulders of whoever is at the wheel. */
export function driverHead(pen: Pen, x: number, y: number, { tones }: Look): void {
  dot(pen, x, y, 3.2, tones.ink);
  blob(
    pen,
    [
      [x - 5, y + 6],
      [x - 3.6, y + 2.6],
      [x + 3, y + 2.4],
      [x + 5, y + 6],
    ],
    tones.ink,
  );
}

/** What a motor leaves behind it: smoke at the pipe and dust off the road. */
export function fumes(pen: Pen, x: number, y: number, going: number, look: Look): void {
  smoke(pen, { x, y, puffs: 5, size: 3.4, rise: 9, wind: -40, seed: 5, speed: 0.6 }, look.time, WARM[2], 0.75 * going);
  pen.save();
  pen.fade(going);
  for (let streak = 0; streak < 4; streak += 1) {
    const age = (((look.time * 1.8 + chance(streak)) % 1) + 1) % 1;
    const from = x + 6 - age * 30;
    const height = -4 - streak * 8;
    line(
      pen,
      [
        [from, height],
        [from - 9 - chance(streak + 4) * 8, height],
      ],
      look.tones.ink,
      0.8,
    );
  }
  pen.restore();
}
