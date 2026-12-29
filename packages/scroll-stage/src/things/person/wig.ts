import { blob, cuts, line, type Spot } from '../../pen/marks.js';
import type { Pen } from '../../pen/pen.js';
import type { Tones } from '../../pen/tones.js';

/** Over the brow, down behind the ear and onto the shoulder. */
const WIG: readonly Spot[] = [
  [2.6, -3.2],
  [0.4, -5.2],
  [-3.4, -4.8],
  [-5.4, -2],
  [-5.6, 2],
  [-6.8, 6],
  [-4.4, 8.6],
  [-1.4, 7],
  [-2.2, 3.4],
  [-0.8, 0.2],
  [0, -2.4],
];

/** A powdered wig with its rolls: the one pale head of hair that says a court or a parliament from across the room. */
export function drawWig(pen: Pen, { ink, paper }: Tones): void {
  blob(pen, WIG, paper);
  line(pen, [...WIG, WIG[0]!], ink, 0.55);
  cuts(pen, ink, [
    [-4.6, -1, 3.6, 0.34, 0.5],
    [-5, 2.2, 3.6, 0.34, 0.45],
    [-5.6, 5.2, 3.6, 0.34, 0.35],
    [-2.6, -3.8, 3.6, 0.22, -0.2],
  ]);
}
