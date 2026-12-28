import { boundsOf, type Bounds } from '../drawing.js';
import type { BenchPart, BoxSize } from '../language.js';
import { PIECES } from '../pieces/index.js';

/** The size a piece really has in its box: a wheel stays round, whatever box it was given. */
export function fittedSize(name: keyof typeof PIECES, [width, height]: BoxSize): BoxSize {
  const { ratio } = PIECES[name];
  if (ratio === undefined) return [width, height];
  const fitted = Math.min(width, height * ratio);
  return [fitted, fitted / ratio];
}

/** Where a part lies on the sheet of 100 by 100 before anything has moved. */
export function boundsOfPart(part: BenchPart): Bounds {
  if ('strokes' in part) return boundsOf(part.strokes);
  const [width, height] = fittedSize(part.is, part.size);
  const [x, y] = part.at;
  return { left: x - width / 2, right: x + width / 2, top: y - height / 2, bottom: y + height / 2 };
}

/** How far the middle of a piece rises when it grows on its foot, as water does. */
export function riseOf(part: BenchPart, size: BoxSize | null): number {
  if ('strokes' in part || size === null || PIECES[part.is].standing !== true) return 0;
  return (fittedSize(part.is, part.size)[1] - fittedSize(part.is, size)[1]) / 2;
}
