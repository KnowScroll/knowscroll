import { curve } from '../../pen/marks.js';
import { clamp } from '../../pen/numbers.js';
import type { Pen } from '../../pen/pen.js';
import { EMBER_RGB, YELLOW_RGB } from '../../pen/tones.js';
import { inked } from '../nature/edge.js';

/** The road a signal takes along a nerve, and how far it may swell to either side of it. */
export interface Road {
  readonly from: number;
  readonly to: number;
  readonly half: (x: number) => number;
}

/**
 * The signal in a firing nerve: three bowed waves of light that run one after another to the right. It is shown by
 * moving, and in a still picture by the bow of the waves.
 */
export function pulse(pen: Pen, { from, to, half }: Road, share: number, time: number, thread: boolean): void {
  if (share <= 0.01) return;
  for (let wave = 0; wave < 3; wave += 1) {
    const along = (((time * 0.55 + wave / 3) % 1) + 1) % 1;
    const x = from + (to - from) * along;
    const reach = half(x) * 0.74;
    const strength = share * clamp(Math.min(along * 6 + 0.2, (1 - along) * 5 + 0.2));
    pen.glow(x, 0, reach + 6, thread ? YELLOW_RGB : EMBER_RGB, 0.9 * strength);
    pen.save();
    pen.fade(strength);
    curve(
      pen,
      [
        [x - reach * 0.34, -reach],
        [x + reach * 0.16, -reach * 0.56],
        [x + reach * 0.34, 0],
        [x + reach * 0.16, reach * 0.56],
        [x - reach * 0.34, reach],
      ],
      false,
    );
    inked(pen, 2.6);
    pen.restore();
  }
}
