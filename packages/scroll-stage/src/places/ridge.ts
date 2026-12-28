import type { Spot } from '../pen/marks.js';
import type { Pen } from '../pen/pen.js';
import { STRIP } from './ground.js';

/** A line of summits or crests across a strip, `x, height above the ground`. Its two ends stand equally high. */
export type Ridge = readonly (readonly [x: number, height: number])[];

/** How high a ridge stands at `x`, straight from one corner to the next. */
export function heightAt(ridge: Ridge, x: number): number {
  const after = ridge.findIndex(([at]) => at >= x);
  const [fromX, from] = ridge[Math.max(0, after - 1)] ?? [0, 0];
  const [toX, to] = ridge[after] ?? [STRIP, from];
  return toX === fromX ? to : from + ((to - from) * (x - fromX)) / (toX - fromX);
}

/** Fills the land under a ridge; a smooth one bends from the middle of one slope to the middle of the next. */
export function fillRidge(pen: Pen, ridge: Ridge, colour: string, smooth = false): void {
  const spots: readonly Spot[] = ridge.map(([x, height]) => [x, -height]);
  pen.beginPath();
  pen.moveTo(0, 6);
  spots.forEach(([x, y], index) => {
    const next = spots[index + 1];
    if (!smooth || index === 0 || next === undefined) pen.lineTo(x, y);
    else pen.quadraticCurveTo(x, y, (x + next[0]) / 2, (y + next[1]) / 2);
  });
  pen.lineTo(STRIP + 2, 6);
  pen.fill(colour);
}
