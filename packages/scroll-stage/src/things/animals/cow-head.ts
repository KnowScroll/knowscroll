import { blob, cuts, dot } from '../../pen/marks.js';
import type { Pen } from '../../pen/pen.js';
import type { Look } from '../look.js';
import { taper } from './tail.js';
import { segment } from '../segment.js';

function horns(pen: Pen, look: Look): void {
  const { tones } = look;
  const { ink, paper } = tones;
  for (const [from, bend, to] of [
    [
      [-1, -6],
      [-4, -11],
      [1, -13.6],
    ],
    [
      [2.4, -6],
      [5, -9.4],
      [9.6, -9.6],
    ],
  ] as const) {
    taper(pen, { from, bend, to, start: 3.6, end: 0.6 }, ink);
    taper(pen, { from, bend, to, start: 2.2, end: 0.2 }, paper);
  }
}

/** A long face, a broad pale muzzle, horns that curve up and ears out sideways. */
export function cowHead(pen: Pen, look: Look): void {
  const { tones } = look;
  const { ink, cut, mid, paper } = tones;
  blob(
    pen,
    [
      [-5, -5],
      [1, -6.6],
      [6, -4],
      [10, 4],
      [13.4, 8],
      [12, 11.6],
      [7.4, 12],
      [3.6, 8],
      [-1, 6],
      [-5.6, 2],
    ],
    ink,
  );
  // The blaze down her face, and the muzzle.
  blob(
    pen,
    [
      [2.2, -5],
      [4.8, -3.4],
      [8.8, 4.4],
      [6.4, 5],
      [3, -1],
    ],
    paper,
  );
  blob(
    pen,
    [
      [7.4, 6],
      [11, 5.6],
      [13.8, 8.4],
      [12.4, 11.8],
      [8, 12],
      [6.2, 9],
    ],
    mid,
  );
  dot(pen, 11.6, 8.6, 0.9, ink);
  segment(pen, [8.4, 10.6], [12, 10.4], ink, 0.6);
  dot(pen, 1.8, -0.8, 1.2, paper);
  dot(pen, 2.1, -0.6, 0.6, ink);
  blob(
    pen,
    [
      [-3.6, -3],
      [-10, -4.6],
      [-12.4, -1.6],
      [-6, -0.2],
    ],
    ink,
  );
  cuts(pen, cut, [[-11, -2.4, 4.6, 0.6, 0.2]]);
  horns(pen, look);
}
