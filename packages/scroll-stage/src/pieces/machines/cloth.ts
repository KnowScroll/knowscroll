import { line, shape, type Spot } from '../../pen/marks.js';
import { chance, TAU } from '../../pen/numbers.js';
import type { Pen } from '../../pen/pen.js';
import { CREAM, INK, WARM, YELLOW } from '../../pen/tones.js';
import type { DrawPiece } from '../look.js';
import { alongLonger } from './metal.js';
import { notched } from './notch.js';

/** One layer of the weave cut through: the ends of the cross threads, and the long thread going over one and under the next. */
function weave(pen: Pen, long: number, middle: number, depth: number, thread: boolean): void {
  const step = Math.max(8, Math.min(15, depth * 1.05));
  const count = Math.max(1, Math.floor((long - 4) / step));
  const start = -(count * step) / 2;
  const radius = Math.max(1.2, Math.min(4.6, depth * 0.2));
  // The long thread passes outside the cross threads, not through them.
  const wave = radius + Math.min(2.4, depth * 0.12);
  for (let index = 0; index < count; index += 1) {
    const x = start + step * (index + 0.5);
    pen.beginPath();
    pen.arc(x, middle, radius, 0, TAU);
    pen.fill(thread ? CREAM : WARM[0]);
    pen.stroke(INK, 1.1);
  }
  for (const [way, colour, width] of [
    [1, INK, 1.9],
    [-1, WARM[1], 0.8],
  ] as const) {
    const spots = Array.from({ length: count * 6 + 1 }, (_, part): Spot => {
      const x = start + (part / 6) * step;
      return [x, middle + Math.sin((part / 6) * Math.PI) * wave * way];
    });
    line(pen, spots, colour, width);
  }
}

/** Threads pulled out of the weave hang into the gap where it tore. */
function frays(pen: Pen, edge: readonly Spot[], way: -1 | 1, short: number, seed: number): void {
  for (let index = 0; index < 5; index += 1) {
    const [x, y] = edge[index] ?? [0, 0];
    const length = 3 + chance(seed + index) * Math.min(11, short * 0.6);
    line(
      pen,
      [
        [x, y + 2],
        [x - way * length * 0.6, y + 2 + (chance(seed + index + 3) - 0.3) * 6],
        [x - way * length, y + 3 + chance(seed + index + 5) * 6],
      ],
      INK,
      1,
    );
  }
}

/** A long flat band of woven cloth, cut through; torn, it parts along a ragged line. */
export const drawCloth: DrawPiece = (pen, look) => {
  const { thread, seed, is } = look;
  const torn = is('torn');
  alongLonger(pen, look, (long, short) => {
    const { outline, edges } = notched(long, short, torn, 22, seed);
    shape(pen, outline, thread ? YELLOW : CREAM, 0.6, seed);
    pen.save();
    pen.beginPath();
    outline.forEach((spot, index) => (index === 0 ? pen.moveTo(...spot) : pen.lineTo(...spot)));
    pen.closePath();
    pen.clip();
    const layers = Math.max(1, Math.round(short / 30));
    const depth = short / layers;
    for (let layer = 0; layer < layers; layer += 1) weave(pen, long, -short / 2 + depth * (layer + 0.5), depth, thread);
    pen.restore();
    line(pen, [...outline, outline[0]!], INK, 1.8);
    edges.forEach((edge, index) => frays(pen, edge, index === 0 ? -1 : 1, short, seed + index * 11));
  });
};
