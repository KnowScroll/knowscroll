import { gouge, shape, type Spot } from '../../pen/marks.js';
import { chance, mix, series } from '../../pen/numbers.js';
import type { Pen } from '../../pen/pen.js';
import type { Look } from '../look.js';

export interface Hatch {
  /** The cuts run in rows from here to there. */
  readonly from: Spot;
  readonly to: Spot;
  readonly rows: number;
  readonly length: number;
  readonly angle: number;
  readonly seed: number;
}

/** Rows of parallel cuts down one face of a mountain: it is this that turns a black shape into a slope. */
export function hatch(pen: Pen, colour: string, { from, to, rows, length, angle, seed }: Hatch): void {
  const next = series(seed);
  pen.beginPath();
  for (let row = 0; row < rows; row += 1) {
    const share = row / Math.max(1, rows - 1);
    for (let index = 0; index < 3; index += 1) {
      const x = mix(from[0], to[0], share) + (index - 1) * 11 + (next() - 0.5) * 8;
      const y = mix(from[1], to[1], share) + (index - 1) * 5 + (next() - 0.5) * 6;
      const long = length * (0.4 + next() * 0.6) * (1 - share * 0.25);
      gouge(pen, x, y, long, 0.7 + next() * 0.7, angle + (next() - 0.5) * 0.16);
    }
  }
  pen.fill(colour);
}

/** Small firs at the foot: beside them the mountain is seen to be huge. */
export function pines(pen: Pen, places: readonly number[], { tones }: Look): void {
  places.forEach((x, index) => {
    const high = 9 + chance(index + 3) * 7;
    const y = -chance(index) * 4;
    shape(
      pen,
      [
        [x, y - high],
        [x + 2.6, y - high * 0.55],
        [x + 1.2, y - high * 0.55],
        [x + 4.4, y - high * 0.12],
        [x - 4.4, y - high * 0.12],
        [x - 1.2, y - high * 0.55],
        [x - 2.6, y - high * 0.55],
      ],
      tones.ink,
      0.2,
      index + 1,
    );
  });
}
