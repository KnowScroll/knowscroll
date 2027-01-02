import { gouge } from '../pen/marks.js';
import { chance } from '../pen/numbers.js';
import type { Pen } from '../pen/pen.js';
import { CREAM, INK, YELLOW } from '../pen/tones.js';

export interface Flame {
  readonly x: number;
  /** Where it stands. */
  readonly y: number;
  readonly width: number;
  readonly height: number;
  readonly seed: number;
}

/** One tongue of fire: a broad foot, a belly, and a tip that licks to one side. */
function tongue(pen: Pen, x: number, y: number, width: number, height: number, lick: number): void {
  pen.moveTo(x - width * 0.4, y);
  pen.bezierCurveTo(x - width * 0.7, y - height * 0.3, x - width * 0.05 - lick, y - height * 0.5, x + lick, y - height);
  pen.bezierCurveTo(
    x + lick * 0.1 + width * 0.02,
    y - height * 0.62,
    x + width * 0.72,
    y - height * 0.36,
    x + width * 0.4,
    y,
  );
  pen.closePath();
}

/** The three tongues of one layer of flame, smaller and narrower the further in it lies. */
function layer(pen: Pen, { x, y, width, height, seed }: Flame, time: number, inset: number): void {
  const beat = (index: number): number => Math.sin(time * (7 + index * 1.3) + seed * 2 + index * 2.1);
  pen.beginPath();
  [
    [-0.34, 0.6, 0.55],
    [0.36, 0.52, 0.5],
    [-0.02, 1, 0.72],
  ].forEach(([across = 0, tall = 0, broad = 0], index) => {
    const high = height * tall * inset * (0.9 + 0.1 * beat(index));
    tongue(pen, x + across * width * inset, y, width * broad * inset, high, beat(index + 3) * width * 0.16 * inset);
  });
}

/**
 * A fire in three layers: a black flame, a pale one inside it and a black heart, so that it reads on a dark hull and on a day sky
 * alike. Only a fire that is the thread of the story is yellow.
 */
export function drawFlames(pen: Pen, flame: Flame, time: number, thread: boolean): void {
  const { x, y, width, height, seed } = flame;
  if (height < 1) return;
  layer(pen, flame, time, 1);
  pen.stroke(INK, Math.max(1.2, width * 0.07));
  pen.fill(INK);
  layer(pen, { ...flame, y: y - height * 0.03 }, time, 0.76);
  pen.fill(thread ? YELLOW : CREAM);
  layer(pen, { ...flame, y: y - height * 0.03, seed: seed + 3 }, time, 0.36);
  pen.fill(INK);
  pen.beginPath();
  gouge(pen, x - width * 0.36, y - 1, height * 0.42, width * 0.035, -1.72 + Math.sin(time * 6 + seed) * 0.1);
  gouge(pen, x + width * 0.34, y - 1, height * 0.36, width * 0.035, -1.38 + Math.sin(time * 5 + seed) * 0.1);
  pen.fill(thread ? YELLOW : CREAM);
  // Sparks that break away and rise: short slivers, black ones that read on the sky.
  pen.beginPath();
  for (let spark = 0; spark < 5; spark += 1) {
    const rise = (((time * (0.5 + chance(seed + spark) * 0.5) + chance(spark * 3 + seed)) % 1) + 1) % 1;
    const sparkX = x + (chance(spark + seed * 5) - 0.5) * width * 1.1 + Math.sin(rise * 7 + spark) * 2;
    const sparkY = y - height * (0.75 + rise * 0.6);
    gouge(pen, sparkX, sparkY, width * 0.16 * (1 - rise), width * 0.04, -1.57 + Math.sin(rise * 7 + spark) * 0.5);
  }
  pen.fill(thread ? YELLOW : INK);
}
