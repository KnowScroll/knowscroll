import { curve, smoke } from '../../pen/marks.js';
import type { Pen } from '../../pen/pen.js';
import { CREAM, EMBER_RGB, RUST, WARM } from '../../pen/tones.js';

type Places = readonly (readonly [x: number, y: number, size: number])[];

/** The three heats of a fire: red outside, orange within, pale at the root. */
const HEATS = [
  { colour: RUST, width: 25, height: 44 },
  { colour: '#FFB02E', width: 16, height: 29 },
  { colour: CREAM, width: 7, height: 13 },
] as const;

/** One tongue of fire on 0,0: a broad foot, a waist, and a tip that whips to one side. */
function tongue(pen: Pen, width: number, height: number, sway: number, colour: string): void {
  curve(pen, [
    [-width * 0.5, -height * 0.06],
    [-width * 0.46, -height * 0.34],
    [-width * 0.52 + sway * 0.4, -height * 0.66],
    [-width * 0.2 + sway * 0.4, -height * 0.48],
    [sway, -height],
    [width * 0.14 + sway * 0.4, -height * 0.58],
    [width * 0.5 + sway * 0.6, -height * 0.74],
    [width * 0.44, -height * 0.3],
    [width * 0.5, -height * 0.04],
    [0, height * 0.14],
  ]);
  pen.fill(colour);
}

/**
 * Flames that burn together. Each heat is painted for all of them before the next, so that they join into one fire. They never stand
 * still.
 */
export function flames(
  pen: Pen,
  places: Places,
  { time, seed, grow }: { time: number; seed: number; grow: number },
): void {
  HEATS.forEach(({ colour, width, height }) => {
    places.forEach(([x, y, size], index) => {
      const own = seed + index;
      const flicker = Math.sin(time * 7 + own * 2.3) * 0.14 + Math.sin(time * 12.7 + own) * 0.08;
      const sway = Math.sin(time * 4.2 + own * 1.7) * 6 * size;
      pen.save();
      pen.translate(x, y);
      tongue(pen, width * size * grow, height * size * grow * (1 + flicker), sway * grow, colour);
      pen.restore();
    });
  });
}

/** A few sparks that the heat carries up. */
function sparks(pen: Pen, burning: number, time: number, seed: number): void {
  for (let spark = 0; spark < 8; spark += 1) {
    const rise = (time * (0.35 + spark * 0.03) + spark * 0.137) % 1;
    const x = Math.sin(spark * 2.4 + seed) * 38 + Math.sin(rise * 7 + spark) * 6;
    pen.save();
    pen.fade(burning * (1 - rise));
    pen.beginPath();
    pen.arc(x, -96 - rise * 46, 1.3, 0, Math.PI * 2);
    pen.fill('#FFB02E');
    pen.restore();
  }
}

/**
 * The fire in a crown. A tree that stands for itself, or leads its part of a wood, has its light, smoke and sparks; the others in a
 * wood only burn, or a great fire would cost too much to draw.
 */
export function blaze(
  pen: Pen,
  places: Places,
  { burning, time, seed, leads }: { burning: number; time: number; seed: number; leads: boolean },
): void {
  const at = places.map(([x, y, size]): [number, number, number] => [x, y + 10, size]);
  if (!leads) {
    flames(pen, at, { time, seed, grow: burning });
    return;
  }
  pen.glow(0, -74, 86, EMBER_RGB, 0.42 * burning + Math.sin(time * 5 + seed) * 0.03);
  smoke(pen, { x: 2, y: -112, puffs: 9, size: 8, rise: 62, wind: 36, seed, speed: 0.14 }, time, WARM[2], burning);
  // Smaller flames between the large ones join them into one fire.
  const between = places.map(([x, y, size], index): [number, number, number] => {
    const [nextX, nextY] = places[(index + 1) % places.length] ?? [x, y];
    return [(x + nextX) / 2, (y + nextY) / 2 + 10, size * 0.66];
  });
  flames(pen, [...between, ...at], { time, seed, grow: burning });
  sparks(pen, burning, time, seed);
}
