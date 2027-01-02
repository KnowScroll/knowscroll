import { cuts, dot, line } from '../../pen/marks.js';
import type { Pen } from '../../pen/pen.js';
import { INK } from '../../pen/tones.js';
import { cord, piece, type Stuff } from '../kit.js';
import type { Look } from '../look.js';
import { flame, pane, type Light } from './light.js';

/** A gas lamp in a street: a fluted post with its ladder bar, and the glazed lantern with a cap and finial. */
export function drawStreet(pen: Pen, look: Look, stuff: Stuff, light: Light): void {
  const { cut } = stuff;
  pen.glow(0, -64, 48, light.rgb, 0.65 * light.on);
  piece(
    pen,
    [
      [-8, 0],
      [-7, -5],
      [-4, -7],
      [-3.4, -14],
      [3.4, -14],
      [4, -7],
      [7, -5],
      [8, 0],
    ],
    stuff,
    0.2,
  );
  piece(
    pen,
    [
      [-2.3, -13],
      [-1.4, -52],
      [1.4, -52],
      [2.3, -13],
    ],
    stuff,
    0.15,
  );
  cuts(pen, cut, [
    [-0.4, -15, 34, 0.45, -1.57],
    [-5, -2.6, 9, 0.45],
    [-2.6, -11, 4.6, 0.4],
  ]);
  line(
    pen,
    [
      [-9, -46],
      [9, -46],
    ],
    INK,
    1.8,
  );
  for (const side of [-1, 1]) {
    dot(pen, side * 9.4, -46, 1.6, INK);
    cord(
      pen,
      [
        [side * 1.4, -38],
        [side * 6.6, -43],
        [side * 5.4, -45.6],
      ],
      INK,
      1.1,
    );
  }
  piece(
    pen,
    [
      [-3, -52],
      [3, -52],
      [5, -55.6],
      [-5, -55.6],
    ],
    stuff,
    0.2,
  );
  pane(
    pen,
    [
      [-6, -55.6],
      [6, -55.6],
      [10, -70],
      [-10, -70],
    ],
    light,
    stuff,
  );
  line(
    pen,
    [
      [0, -55.6],
      [0, -70],
    ],
    INK,
    1.1,
  );
  flame(pen, 0, -57, 0.62, look, light);
  piece(
    pen,
    [
      [-13.4, -69.6],
      [13.4, -69.6],
      [5, -76],
      [-5, -76],
    ],
    stuff,
    0.2,
  );
  dot(pen, 0, -77, 2.2, INK);
  cuts(pen, cut, [
    [-9.6, -71.4, 9, 0.5, -0.45],
    [1.6, -71, 8, 0.35],
  ]);
}
