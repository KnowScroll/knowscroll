import { line } from '../../pen/marks.js';
import type { Pen } from '../../pen/pen.js';
import type { Tones } from '../../pen/tones.js';
import { faded } from '../kit.js';

/*
 * A shut lid and an open mouth are a few thin cuts, which nobody sees at the size of a phone. Sleep and a shout therefore each have
 * a sign beside the face that is read from any distance.
 */

/** Three Zs that climb away from a sleeper, each larger than the one below it. */
export function sleeping(pen: Pen, weight: number, time: number, { ink }: Tones): void {
  faded(pen, weight, () => {
    for (const [index, [x, y, size]] of (
      [
        [23, -68, 4.6],
        [28, -78, 6],
        [31, -91, 8],
      ] as const
    ).entries()) {
      const rise = Math.sin(time * 1.4 - index * 0.9) * 1.2;
      line(
        pen,
        [
          [x, y + rise],
          [x + size, y + rise],
          [x, y + size + rise],
          [x + size, y + size + rise],
        ],
        ink,
        1.2 + size * 0.14,
      );
    }
  });
}

/** Strokes that fly from an open mouth. */
export function shouting(pen: Pen, weight: number, time: number, { ink }: Tones): void {
  faded(pen, weight, () => {
    const beat = 1 + Math.sin(time * 9) * 0.1;
    for (const turn of [-0.52, 0, 0.52]) {
      const at = (far: number) => [17 + Math.cos(turn) * far, -40 + Math.sin(turn) * far] as const;
      line(pen, [at(9), at(9 + 12 * beat)], ink, 2.4);
    }
  });
}
