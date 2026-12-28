import { smoke } from '../../pen/marks.js';
import type { Pen } from '../../pen/pen.js';
import { EMBER_RGB, WARM } from '../../pen/tones.js';
import { drawFlames } from '../flame.js';

type Places = readonly (readonly [x: number, foot: number, width: number, height: number])[];

export interface Burning {
  /** How far the fire has taken hold, 0 to 1. */
  readonly burning: number;
  readonly time: number;
  readonly seed: number;
  /** A tree that stands for itself, or leads its part of a wood: it has a light and smoke of its own. */
  readonly leads: boolean;
}

/** The fire in a crown, in the same flames as every fire of the library. */
export function blaze(pen: Pen, places: Places, { burning, time, seed, leads }: Burning): void {
  if (leads) {
    pen.glow(0, -76, 92, EMBER_RGB, 0.45 * burning + Math.sin(time * 5 + seed) * 0.03 * burning);
    smoke(pen, { x: 4, y: -128, puffs: 9, size: 8, rise: 58, wind: 36, seed, speed: 0.14 }, time, WARM[2], burning);
  }
  places.forEach(([x, foot, width, height], index) => {
    const flame = { x, y: foot, width: width * burning, height: height * burning, seed: seed + index * 2 };
    drawFlames(pen, flame, time, false);
  });
}
