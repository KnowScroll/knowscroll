import { curve, cuts, type Spot } from '../../pen/marks.js';
import { mix } from '../../pen/numbers.js';
import type { Pen } from '../../pen/pen.js';
import { CREAM, INK, PAPER, RUST, WATER, YELLOW, YELLOW_RGB } from '../../pen/tones.js';
import type { DrawPiece, PieceLook } from '../look.js';
import { body, inked } from './edge.js';

/** The husk, round its own middle, as parts of its half size: a pip, pointed at the top and full below. */
const HUSK: readonly Spot[] = [
  [0.04, -1.04],
  [0.2, -0.82],
  [0.56, -0.36],
  [0.74, 0.22],
  [0.62, 0.72],
  [0.26, 0.97],
  [-0.22, 0.98],
  [-0.62, 0.74],
  [-0.74, 0.24],
  [-0.56, -0.34],
  [-0.16, -0.82],
];

/** The husk with the ridges that run from its point to its foot, pale on the lit side and dark on the other. */
function husk(pen: Pen, size: number, { thread }: PieceLook): void {
  body(
    pen,
    HUSK.map(([x, y]): Spot => [x * size, y * size]),
    thread ? YELLOW : RUST,
    2.6,
  );
  for (const [bow, width] of [
    [-0.44, 1.2],
    [-0.04, 1.6],
    [0.38, 1.2],
  ] as const) {
    curve(
      pen,
      [
        [size * 0.01, -size * 0.8],
        [size * bow * 0.8, -size * 0.28],
        [size * bow, size * 0.28],
        [size * bow * 0.5, size * 0.84],
      ],
      false,
    );
    pen.stroke(INK, width);
  }
  cuts(pen, thread ? INK : CREAM, [
    [-size * 0.6, size * 0.02, size * 0.5, 1.4, 1.5],
    [-size * 0.32, -size * 0.5, size * 0.36, 1, 2.1],
    [-size * 0.24, size * 0.34, size * 0.34, 0.9, 1.55],
  ]);
}

/** The first root, down into the dark, with its fine hairs. */
function root(pen: Pen, from: number, to: number, grown: number): void {
  const end = mix(from, to, grown);
  curve(
    pen,
    [
      [0, from],
      [-3, mix(from, end, 0.35)],
      [3, mix(from, end, 0.7)],
      [0, end],
    ],
    false,
  );
  inked(pen, 3.4);
  pen.stroke(CREAM, 1.2);
  pen.beginPath();
  for (let hair = 1; hair <= 4; hair += 1) {
    const y = mix(from, end, hair / 5);
    const side = hair % 2 === 0 ? 1 : -1;
    pen.moveTo(side * 1.6, y);
    pen.quadraticCurveTo(side * 8, y + 1, side * (8 + grown * 4), y + 7 * grown);
  }
  inked(pen, 0.9);
}

/** One of the two first leaves, growing from its foot towards `side`. */
function firstLeaf(pen: Pen, side: -1 | 1, long: number, thread: boolean): void {
  body(
    pen,
    [
      [0, 0],
      [side * long * 0.32, -long * 0.44],
      [side * long * 0.82, -long * 0.46],
      [side * long, -long * 0.2],
      [side * long * 0.62, long * 0.04],
      [side * long * 0.26, long * 0.1],
    ],
    thread ? YELLOW : WATER,
    2,
  );
  curve(
    pen,
    [
      [side * 2, -1],
      [side * long * 0.42, -long * 0.2],
      [side * long * 0.8, -long * 0.25],
    ],
    false,
  );
  pen.stroke(thread ? INK : PAPER, 1.1);
}

/** A seed. Sprouting, its root goes down and a shoot comes up with two leaves. */
export const drawSeed: DrawPiece = (pen, look) => {
  const { width, height, time, seed, thread } = look;
  const sprouting = look.is('sprouting');
  const size = height * mix(0.4, 0.17, sprouting);
  const at = mix(0, height * 0.17, sprouting);
  if (thread) pen.glow(0, at, size * 2, YELLOW_RGB, 0.35);
  if (sprouting > 0.05) {
    root(pen, at + size * 0.8, height / 2 - 2, sprouting);
    const tip = mix(at, -height * 0.2, sprouting);
    const sway = Math.sin(time * 0.9 + seed) * 2 * sprouting;
    curve(
      pen,
      [
        [0, at - size * 0.6],
        [width * 0.05, mix(at, tip, 0.5)],
        [sway, tip],
      ],
      false,
    );
    inked(pen, 4.4);
    pen.stroke(thread ? YELLOW : CREAM, 1.6);
    pen.save();
    pen.translate(sway, tip);
    for (const side of [-1, 1] as const) firstLeaf(pen, side, width * 0.44 * sprouting, thread);
    pen.restore();
  }
  pen.save();
  pen.translate(0, at);
  pen.rotate(mix(0.2, -0.15, sprouting));
  husk(pen, size, look);
  pen.restore();
};
