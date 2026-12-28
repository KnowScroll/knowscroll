import { cuts, dot, line, shape, type Gouge } from '../../pen/marks.js';
import { chance } from '../../pen/numbers.js';
import type { Pen } from '../../pen/pen.js';
import { INK, PAPER, YELLOW } from '../../pen/tones.js';
import type { DrawPiece, PieceLook } from '../look.js';
import { cutColour, edged } from '../rim.js';
import { alongLonger } from './metal.js';
import { notched } from './notch.js';

/** The grain of the block: long thin cuts that run the long way, more of them on a larger face. */
function grain(long: number, short: number, seed: number): readonly Gouge[] {
  const rows = Math.min(9, Math.floor((short - 10) / 13));
  return Array.from({ length: Math.max(0, rows) }, (_, row): Gouge => {
    const y = -short / 2 + 12 + (row * (short - 20)) / Math.max(1, rows);
    const length = long * (0.2 + chance(seed + row) * 0.45);
    const x = -long / 2 + 6 + chance(seed + row + 31) * Math.max(0, long - length - 12);
    return [x, y, length, 0.55 + chance(seed + row + 7) * 0.5];
  });
}

/** Light along the upper and the left edge, and a bolt in each corner of a large face. */
function bevel(pen: Pen, long: number, short: number, colour: string): void {
  const [half, high] = [long / 2, short / 2];
  if (short < 9 || long < 16) return;
  cuts(pen, colour, [
    [-half + 3, -high + 3.4, long - 8, 1.5],
    [-half + 3.4, -high + 6, Math.max(0, short - 11), 1.1, Math.PI / 2],
  ]);
  if (short < 44 || long < 60) return;
  for (const x of [-half + 10, half - 10]) for (const y of [-high + 10, high - 10]) dot(pen, x, y, 2.2, colour);
}

/** Slanting strokes along the foot, where the light does not come. */
function shade(pen: Pen, long: number, short: number): void {
  if (short < 14) return;
  for (let x = -long / 2 + 9; x < long / 2 - 4; x += 8)
    line(
      pen,
      [
        [x, short / 2 - 2],
        [x + 4, short / 2 - Math.min(9, short * 0.2)],
      ],
      INK,
      0.9,
    );
}

/** A flat body of any shape, dark or pale, whole or with a break that runs through it. */
function slab(pen: Pen, look: PieceLook, pale: boolean): void {
  const { thread, seed } = look;
  const broken = look.is('cracked');
  alongLonger(pen, look, (long, short) => {
    const { outline, edges } = notched(long, short, broken, 9, seed);
    if (pale) {
      shape(pen, outline, thread ? YELLOW : PAPER, 0.3, seed);
      line(pen, [...outline, outline[0]!], INK, 1.8);
    } else edged(pen, outline, thread, seed);
    const ink = pale ? INK : cutColour(thread);
    pen.save();
    pen.beginPath();
    outline.forEach((spot, index) => (index === 0 ? pen.moveTo(...spot) : pen.lineTo(...spot)));
    pen.closePath();
    pen.clip();
    cuts(pen, ink, grain(long, short, seed));
    if (pale) shade(pen, long, short);
    else bevel(pen, long, short, ink);
    pen.restore();
    if (edges.length === 0) return;
    // Small cracks run off the main one.
    pen.save();
    pen.fade(broken);
    for (const [index, edge] of edges.entries()) {
      const [x, y] = edge[2] ?? [0, 0];
      const way = index === 0 ? -1 : 1;
      line(
        pen,
        [
          [x, y],
          [x + way * 8, y + 3],
          [x + way * 13, y + 10],
        ],
        pale ? INK : PAPER,
        1.1,
      );
    }
    pen.restore();
  });
}

export const drawBlock: DrawPiece = (pen, look) => slab(pen, look, false);
export const drawPlate: DrawPiece = (pen, look) => slab(pen, look, true);
