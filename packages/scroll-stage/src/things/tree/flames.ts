import { smoke } from '../../pen/marks.js';
import type { Pen } from '../../pen/pen.js';
import { EMBER_RGB, WARM } from '../../pen/tones.js';
import { drawFlames } from '../flame.js';

type Places = readonly (readonly [x: number, y: number, size: number])[];

/**
 * The fire in a crown, in the same flames as every fire of the library. A tree that stands for itself, or leads its part of a wood,
 * has a light and smoke of its own; the others in a wood only burn, or a great fire would cost too much to draw.
 */
export function blaze(
  pen: Pen,
  places: Places,
  { burning, time, seed, leads }: { burning: number; time: number; seed: number; leads: boolean },
): void {
  if (leads) {
    pen.glow(0, -74, 86, EMBER_RGB, 0.42 * burning + Math.sin(time * 5 + seed) * 0.03);
    smoke(pen, { x: 2, y: -112, puffs: 9, size: 8, rise: 62, wind: 36, seed, speed: 0.14 }, time, WARM[2], burning);
  }
  places.forEach(([x, y, size], index) => {
    const grown = size * burning;
    drawFlames(pen, { x, y: y + 10, width: 26 * grown, height: 40 * grown, seed: seed + index }, time, false);
  });
}
