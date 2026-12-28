import type { Pen } from '../../pen/pen.js';
import type { PieceLook } from '../look.js';

/**
 * For a piece that lies along the longer side of its box. It draws as if the box were wide, `long` by `thick` about
 * 0,0; a tall box turns it on end, its left end uppermost.
 */
export function along(pen: Pen, { width, height }: PieceLook, draw: (long: number, thick: number) => void): void {
  const lying = width >= height;
  pen.save();
  if (!lying) pen.rotate(Math.PI / 2);
  draw(lying ? width : height, lying ? height : width);
  pen.restore();
}
