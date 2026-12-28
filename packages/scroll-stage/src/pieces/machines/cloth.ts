import { line, type Spot } from '../../pen/marks.js';
import { chance, clamp, mix } from '../../pen/numbers.js';
import type { Pen } from '../../pen/pen.js';
import { CREAM, INK, PAPER, WARM, YELLOW } from '../../pen/tones.js';
import type { DrawPiece } from '../look.js';
import { inked } from '../nature/edge.js';
import { alongLonger } from './metal.js';

/** One end of a layer: where it is, how ragged it is, and which way it faces. */
interface End {
  readonly x: number;
  readonly ragged: number;
  readonly way: -1 | 1;
}

/** The points down one end, from the top edge to the bottom edge. */
function endSpots({ x, ragged }: End, y: number, depth: number, seed: number): readonly Spot[] {
  return [0, 0.25, 0.5, 0.75, 1].map((share, index): Spot => {
    const jag = (chance(seed + index) - 0.5) * 11 * ragged;
    return [x + jag, y - depth / 2 + depth * share];
  });
}

/** A few threads that have come loose from an end. */
function loose(pen: Pen, { x, way }: End, y: number, depth: number, length: number, seed: number): void {
  for (let index = 0; index < 3; index += 1) {
    const from: Spot = [x - way * 2, y + (index - 1) * depth * 0.3];
    const reach = length * (0.6 + chance(seed + index) * 0.5);
    const spots: readonly Spot[] = [
      from,
      [x + way * reach * 0.6, from[1] + (chance(seed + index + 3) - 0.5) * 3],
      [x + way * reach, from[1] + (chance(seed + index + 7) - 0.2) * 5],
    ];
    line(pen, spots, PAPER, 2.4);
    line(pen, spots, INK, 1);
  }
}

/** Short straight strokes, lying and standing by turns: the over and under of a weave. */
function hatches(pen: Pen, left: number, right: number, y: number, depth: number): void {
  const step = 7;
  const rows = depth > 13 ? [-depth * 0.2, depth * 0.2] : [0];
  rows.forEach((rise, row) => {
    for (let index = 0; left + 6 + index * step < right - 4; index += 1) {
      const x = left + 6 + index * step;
      const lying = (index + row) % 2 === 0;
      const reach = Math.min(2.4, depth * 0.18);
      const spots: readonly Spot[] = lying
        ? [
            [x - 2.4, y + rise],
            [x + 2.4, y + rise],
          ]
        : [
            [x, y + rise - reach],
            [x, y + rise + reach],
          ];
      line(pen, spots, WARM[2], 1.1);
    }
  });
}

/** One thin layer seen from the side, with soft edges above and below. */
function layer(pen: Pen, ends: readonly [End, End], y: number, depth: number, thread: boolean, seed: number): void {
  const [left, right] = ends;
  if (right.x - left.x < 6) return;
  const leftSpots = endSpots(left, y, depth, seed);
  const rightSpots = endSpots(right, y, depth, seed);
  const [top, foot] = [y - depth / 2, y + depth / 2];
  const soft = Math.min(1.8, depth * 0.12);
  const count = Math.max(2, Math.round((right.x - left.x) / 34));
  const step = (right.x - left.x) / count;
  pen.beginPath();
  pen.moveTo(...(leftSpots[0] ?? [left.x, top]));
  for (let index = 0; index < count; index += 1) {
    const x = left.x + step * index;
    pen.quadraticCurveTo(x + step / 2, top + (index % 2 === 0 ? -soft : soft), x + step, top);
  }
  rightSpots.forEach((spot) => pen.lineTo(...spot));
  for (let index = count; index > 0; index -= 1) {
    const x = left.x + step * index;
    pen.quadraticCurveTo(x - step / 2, foot + (index % 2 === 0 ? soft : -soft), x - step, foot);
  }
  [...leftSpots].reverse().forEach((spot) => pen.lineTo(...spot));
  pen.closePath();
  inked(pen, 2.6);
  pen.fill(thread ? YELLOW : CREAM);
  hatches(pen, left.x, right.x, y, depth);
}

/** Two or three thin layers of woven cloth, seen from the side; torn, each parts along its own ragged ends. */
export const drawCloth: DrawPiece = (pen, look) => {
  const { thread, seed, is } = look;
  const torn = is('torn');
  alongLonger(pen, look, (long, short) => {
    const layers = short >= 46 ? 3 : short >= 26 ? 2 : 1;
    const pitch = Math.min(short / layers, 42);
    const depth = clamp(pitch * 0.68, 7, 26);
    const threads = Math.min(9, long * 0.07);
    const half = long / 2 - threads - 1;
    const gap = torn * Math.min(48, long * 0.3);
    for (let index = 0; index < layers; index += 1) {
      const y = (index - (layers - 1) / 2) * pitch;
      const at = (chance(seed + index * 7) - 0.5) * 14;
      const outer = (way: -1 | 1): End => ({ x: way * half, ragged: 0.25, way });
      const broken = (way: -1 | 1): End => ({ x: at + (way * gap) / 2, ragged: torn, way });
      const parts: readonly (readonly [End, End])[] =
        torn > 0.02
          ? [
              [outer(-1), broken(-1)],
              [broken(1), outer(1)],
            ]
          : [[outer(-1), outer(1)]];
      parts.forEach((ends) => layer(pen, ends, y, depth, thread, seed + index * 13));
      loose(pen, outer(-1), y, depth, threads, seed + index);
      loose(pen, outer(1), y, depth, threads, seed + index + 20);
      // Threads pulled out of the weave hang into the gap.
      if (torn > 0.3) {
        loose(pen, { x: at - gap / 2, ragged: 0, way: 1 }, y, depth, mix(1, gap * 0.22, torn), seed + index + 40);
        loose(pen, { x: at + gap / 2, ragged: 0, way: -1 }, y, depth, mix(1, gap * 0.22, torn), seed + index + 60);
      }
    }
  });
};
