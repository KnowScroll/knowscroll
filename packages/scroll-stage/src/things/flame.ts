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

/**
 * A fire: pale tongues with a black edge, so that it reads on a dark hull and on a day sky alike. Only a fire that is the thread of the
 * story is yellow.
 */
export function drawFlames(pen: Pen, flame: Flame, time: number, thread: boolean): void {
  const { x, y, width, height, seed } = flame;
  if (height < 1) return;
  const beat = (index: number): number => Math.sin(time * (7 + index * 1.3) + seed * 2 + index * 2.1);
  const tongues = [
    [-0.34, 0.6, 0.55],
    [0.36, 0.52, 0.5],
    [-0.02, 1, 0.72],
  ] as const;
  pen.beginPath();
  tongues.forEach(([across, tall, broad], index) => {
    const high = height * tall * (0.9 + 0.1 * beat(index));
    tongue(pen, x + across * width, y, width * broad, high, beat(index + 3) * width * 0.16);
  });
  pen.stroke(INK, Math.max(1.4, width * 0.11));
  pen.fill(thread ? YELLOW : CREAM);
  // The heart of the fire: a black fork at its foot with two thin cuts that rise from it.
  pen.beginPath();
  tongue(pen, x - width * 0.04, y, width * 0.34, height * (0.42 + 0.04 * beat(5)), beat(6) * width * 0.1);
  pen.fill(INK);
  pen.beginPath();
  gouge(pen, x - width * 0.34, y - 1, height * 0.34, width * 0.04, -1.7 + beat(1) * 0.1);
  gouge(pen, x + width * 0.3, y - 1, height * 0.28, width * 0.04, -1.35 + beat(2) * 0.1);
  pen.fill(INK);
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
