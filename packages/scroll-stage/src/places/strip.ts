import type { Light } from '@knowscroll/scroll-model/stage';
import type { Pen } from '../pen/pen.js';
import { roll, STRIP } from './ground.js';

/** How many of the far windows and lamps burn in each light. */
export const LAMPLIGHT: Readonly<Record<Light, number>> = { dawn: 0.2, day: 0, dusk: 0.8, night: 0.55 };
/** A lit pane far off: pale, and never yellow. */
export const LIT = '#D6CDB2';

export interface Strip {
  /** Everything that changes what is painted. */
  readonly key: string;
  readonly top: number;
}

/**
 * A row of scenery, painted once as a strip that repeats without a seam and then moved along. `paint` keeps what it draws between 0
 * and STRIP, so that nothing is cut in two at the seam.
 */
export function drawStrip(pen: Pen, { key, top }: Strip, pan: number, paint: (sheet: Pen) => void): void {
  roll(pan, (left) => {
    pen.save();
    pen.translate(left, 0);
    pen.sprite(key, { left: 0, top, width: STRIP + 2, height: 12 - top }, 1, paint);
    pen.restore();
  });
}
