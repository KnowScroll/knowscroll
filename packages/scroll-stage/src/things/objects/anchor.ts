import { cuts, dot, ring } from '../../pen/marks.js';
import { INK } from '../../pen/tones.js';
import { sweeps } from '../carve.js';
import { cord, piece, round, stuffOf, threadGlow } from '../kit.js';
import type { DrawThing } from '../look.js';

/** A ship's anchor standing on its crown: ring, stock, shank, two arms with flukes, and its chain lying by. */
export const anchor: DrawThing = (pen, look) => {
  const stuff = stuffOf(look);
  const { cut } = stuff;
  threadGlow(pen, stuff, 0, -44, 60);
  // The cable comes down from the ring and lies on the ground.
  for (const [x, y, tall] of [
    [9, -83, 0],
    [15, -78, 1],
    [19, -71, 0],
    [22, -63, 1],
    [23.6, -54, 0],
    [24, -45, 1],
    [23.6, -36, 0],
    [23, -27, 1],
    [23.6, -18, 0],
    [25.6, -10, 1],
    [29, -4, 0],
    [33.4, -2.6, 0],
  ] as const) {
    pen.beginPath();
    pen.ellipse(x, y, tall === 1 ? 1.7 : 3.6, tall === 1 ? 5.4 : 3.6, tall === 1 ? -0.2 : 0, 0, Math.PI * 2);
    pen.stroke(INK, 2);
  }
  // Ring and shank.
  ring(pen, 0, -82, 6, 4.4, INK);
  if (stuff.thread) ring(pen, 0, -82, 6, 2.4, stuff.body);
  piece(
    pen,
    [
      [-3.6, -77],
      [3.6, -77],
      [4.4, -12],
      [-4.4, -12],
    ],
    stuff,
    0.1,
  );
  // The stock across the top, with its two knobs.
  piece(
    pen,
    [
      [-23, -68.6],
      [-6, -70.4],
      [6, -70.4],
      [23, -68.6],
      [23, -65.4],
      [6, -63.6],
      [-6, -63.6],
      [-23, -65.4],
    ],
    stuff,
    0.15,
  );
  for (const x of [-23.6, 23.6]) {
    dot(pen, x, -67, 3.6, INK);
    dot(pen, x, -67, 2.4, stuff.body);
  }
  // Arms curving up from the crown, each ending in a broad fluke.
  round(
    pen,
    [
      [-28, -31],
      [-24, -18],
      [-14, -10],
      [-4, -12],
      [4, -12],
      [14, -10],
      [24, -18],
      [28, -31],
      [33, -22],
      [24, -8],
      [10, -1],
      [0, 1],
      [-10, -1],
      [-24, -8],
      [-33, -22],
    ],
    stuff,
  );
  for (const side of [-1, 1])
    piece(
      pen,
      [
        [side * 30, -41],
        [side * 35, -20],
        [side * 29, -24],
        [side * 21, -22],
      ],
      stuff,
      0.2,
    );
  dot(pen, 0, -1.6, 3, stuff.thread ? stuff.body : INK);
  cuts(pen, cut, [
    [-1.4, -16, 44, 0.8, -Math.PI / 2],
    [-19, -67.4, 13, 0.5],
    [6, -67.6, 13, 0.5],
  ]);
  sweeps(pen, cut, [
    [[-28.6, -22], [-18, -7], [-4, -3.6], 1.2],
    [[29.4, -22], [23, -11], [15, -6.4], 0.7],
    [[-30.4, -34], [-31.6, -28], [-32, -23], 0.7],
  ]);
  cord(
    pen,
    [
      [-5, -10],
      [0, -8.6],
      [5, -10],
    ],
    cut,
    0.8,
  );
};
