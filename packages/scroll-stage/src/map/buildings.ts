import { INK } from '../pen/tones.js';
import { chance } from '../pen/numbers.js';
import type { Pen } from '../pen/pen.js';
import type { MapColours } from './colours.js';

/** The small things a map is built from. Their foot is at x, y. */

/** One house, about 8 wide at size 1. */
export function hut(pen: Pen, x: number, y: number, size: number, wall: string, roof: string): void {
  pen.beginPath();
  pen.rect(x - 3 * size, y - 4 * size, 6 * size, 4 * size);
  pen.fill(wall);
  pen.beginPath();
  pen.moveTo(x - 4 * size, y - 3.6 * size);
  pen.lineTo(x - 2 * size, y - 7.4 * size);
  pen.lineTo(x + 2.6 * size, y - 7.4 * size);
  pen.lineTo(x + 4.2 * size, y - 3.6 * size);
  pen.fill(roof);
}

/** A chimney; when it burns there is a little fire at its top. */
export function stack(pen: Pen, x: number, y: number, height: number, burning: boolean): void {
  pen.beginPath();
  pen.moveTo(x - 1.9, y);
  pen.lineTo(x - 1.2, y - height);
  pen.lineTo(x + 1.2, y - height);
  pen.lineTo(x + 1.9, y);
  pen.fill(burning ? INK : '#1B1F24');
  if (!burning) return;
  pen.beginPath();
  pen.rect(x - 1.1, y - height - 0.6, 2.2, 1.5);
  pen.fill('#FFB02E');
}

/** A block of offices or stores with two faces and rows of windows; `lit` of 1 lights them all. */
export function block(
  pen: Pen,
  spot: {
    readonly x: number;
    readonly y: number;
    readonly half: number;
    readonly height: number;
    readonly seed: number;
  },
  lit: number,
  edge: string,
  light: string,
): void {
  const { x, y, half, height, seed } = spot;
  pen.beginPath();
  pen.moveTo(x - half, y - 3);
  pen.lineTo(x - half, y - 3 - height);
  pen.lineTo(x - half * 0.1, y - 6 - height);
  pen.lineTo(x + half, y - 3 - height);
  pen.lineTo(x + half, y - 3);
  pen.lineTo(x, y + 1);
  pen.fill(INK);
  pen.beginPath();
  pen.moveTo(x - half, y - 3 - height);
  pen.lineTo(x, y - height);
  pen.lineTo(x + half, y - 3 - height);
  pen.stroke(edge, 0.7);
  if (lit <= 0.02) return;
  pen.beginPath();
  for (let row = 0; row < Math.floor(height / 6.2); row += 1) {
    const level = y - height + 4 + row * 6;
    if (level > y - 2) break;
    for (let column = 0; column < 3; column += 1) {
      const step = column * half * 0.3;
      if (chance(seed * 31 + row * 7 + column) < lit * 0.84)
        pen.rect(x - half + 1.4 + step, level - 2.4 + column * 0.9, half * 0.17, 3);
      if (chance(seed * 17 + row * 5 + column) < lit * 0.84)
        pen.rect(x + half * 0.14 + step, level - 0.2 - column * 0.9, half * 0.17, 3);
    }
  }
  pen.fill(light);
}

/** A castle, a lighthouse, a peak, a mast and a tent, each in one shape. */
export function keep(pen: Pen, x: number, y: number, { house }: MapColours): void {
  pen.beginPath();
  for (const [left, width, height] of [
    [-15, 9, 24],
    [-7, 14, 17],
    [6, 9, 28],
  ] as const) {
    pen.rect(x + left, y - height, width, height);
    for (let tooth = 0; tooth < width; tooth += 4) pen.rect(x + left + tooth, y - height - 2.4, 2, 2.6);
  }
  pen.fill(INK);
  pen.beginPath();
  pen.rect(x - 2, y - 8, 4, 8);
  pen.rect(x + 9.5, y - 20, 2, 4);
  pen.rect(x - 11.5, y - 17, 2, 4);
  pen.fill(house);
}

export function peak(pen: Pen, x: number, y: number, size: number, { house }: MapColours): void {
  pen.beginPath();
  pen.moveTo(x - 22 * size, y);
  pen.lineTo(x - 7 * size, y - 24 * size);
  pen.lineTo(x - 1 * size, y - 34 * size);
  pen.lineTo(x + 7 * size, y - 21 * size);
  pen.lineTo(x + 22 * size, y);
  pen.fill(INK);
  pen.beginPath();
  pen.moveTo(x - 6 * size, y - 25.5 * size);
  pen.lineTo(x - 1 * size, y - 34 * size);
  pen.lineTo(x + 5.6 * size, y - 23 * size);
  pen.lineTo(x + 1.6 * size, y - 25 * size);
  pen.lineTo(x - 1 * size, y - 21 * size);
  pen.fill(house);
}

export function mast(pen: Pen, x: number, y: number, height: number, { house }: MapColours): void {
  pen.beginPath();
  pen.moveTo(x - 6, y - 2);
  pen.quadraticCurveTo(x, y + 4, x + 7, y - 2);
  pen.fill(INK);
  pen.beginPath();
  pen.moveTo(x, y - 2);
  pen.lineTo(x, y - height);
  pen.stroke(INK, 1);
  pen.beginPath();
  pen.moveTo(x + 0.8, y - height + 1);
  pen.quadraticCurveTo(x + 6.5, y - height * 0.55, x + 0.8, y - 4);
  pen.fill(house);
}

export function tent(pen: Pen, x: number, y: number, size: number, { house }: MapColours): void {
  pen.beginPath();
  pen.moveTo(x - 5 * size, y);
  pen.lineTo(x, y - 8 * size);
  pen.lineTo(x + 5 * size, y);
  pen.fill(house);
  pen.beginPath();
  pen.moveTo(x - 1.4 * size, y);
  pen.lineTo(x, y - 5 * size);
  pen.lineTo(x + 1.4 * size, y);
  pen.fill(INK);
}
