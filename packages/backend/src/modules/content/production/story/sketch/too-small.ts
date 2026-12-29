import { SKETCH_SHEET } from '@knowscroll/scroll-model/stage';
import type { DrawnPicture, Spot } from './replay.js';

/**
 * How much of the sheet the drawing takes. Of 147 pictures that reviewers judged, all 6 that took less than a quarter of it were bad, and none of
 * the 97 good ones was that small. What runs from edge to edge is ground or water, and does not make a small thing large.
 */
const LEAST_SHARE = 0.25;
const LEAST_WIDTH = 0.4;
const EDGE_TO_EDGE = 0.9;
const { width, height } = SKETCH_SHEET;

const within = (value: number, most: number): number => Math.min(most, Math.max(0, value));
const length = (values: readonly number[]): number => Math.max(...values) - Math.min(...values);

export function tooSmall({ marks }: DrawnPicture): string | null {
  const things = marks
    .map(({ paths }) => paths.flat().map(([x, y]): Spot => [within(x, width), within(y, height)]))
    .filter((spots) => length(spots.map(([x]) => x)) < EDGE_TO_EDGE * width)
    .flat();
  if (things.length === 0) return null;
  const [wide, high] = [length(things.map(([x]) => x)), length(things.map(([, y]) => y))];
  if (wide >= LEAST_WIDTH * width && wide * high >= LEAST_SHARE * width * height) return null;
  return `all that is drawn is ${String(Math.round(wide))} wide and ${String(Math.round(high))} high on a sheet of ${String(width)} by ${String(height)}; come much closer, so that it fills the sheet`;
}
