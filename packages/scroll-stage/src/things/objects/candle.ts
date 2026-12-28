import { blob, cuts, dot, line, shape } from '../../pen/marks.js';
import type { Pen } from '../../pen/pen.js';
import { INK, PAPER, WARM } from '../../pen/tones.js';
import { sweeps } from '../carve.js';
import { cord, faded, round, stuffOf } from '../kit.js';
import type { DrawThing } from '../look.js';
import { flame, lightOf } from './light.js';

/** A candle in a chamber stick: a saucer with a finger ring, the socket, the pale wax with its drips, and the flame. */
export const candle: DrawThing = (pen: Pen, look) => {
  const stuff = stuffOf(look);
  const { cut } = stuff;
  const light = lightOf(look);
  pen.glow(0, -38, 40, light.rgb, 0.7 * light.on);
  // The ring for a finger.
  pen.beginPath();
  pen.arc(8.4, -7, 3.4, 0, Math.PI * 2);
  pen.stroke(stuff.thread ? stuff.body : INK, 2.2);
  round(
    pen,
    [
      [-10.6, -6],
      [-8, -2],
      [-3, 0],
      [4, 0],
      [9, -2],
      [11, -6],
      [0, -5],
    ],
    stuff,
  );
  round(
    pen,
    [
      [-4.4, -5],
      [-5.4, -10.4],
      [5.4, -10.4],
      [4.4, -5],
    ],
    stuff,
  );
  sweeps(pen, cut, [
    [[-8.4, -4.4], [-4, -1.8], [3, -1.6], 0.55],
    [[-3.6, -8.6], [0, -7.6], [4, -8.6], 0.45],
  ]);
  // Wax is pale, with its black edge and the runs down its sides.
  const wax = [
    [-3.9, -10],
    [-4, -29.6],
    [-2, -31.4],
    [1.4, -29.8],
    [3.9, -30.6],
    [4, -10],
  ] as const;
  shape(pen, wax, PAPER, 0.2);
  line(pen, [...wax, wax[0]], INK, 0.9);
  cuts(pen, WARM[1], [
    [2.3, -28, 15, 0.8, 1.57],
    [-0.4, -12, 7, 0.4, -1.57],
  ]);
  blob(
    pen,
    [
      [-4.4, -29.4],
      [-2.6, -30.2],
      [-2.2, -23],
      [-3.4, -20.6],
      [-4.4, -23],
    ],
    PAPER,
  );
  dot(pen, -3.5, -20.8, 1.2, PAPER);
  cord(
    pen,
    [
      [0, -30.4],
      [-0.2, -33],
      [0.9, -35],
    ],
    INK,
    0.9,
  );
  flame(pen, 0.4, -32.6, 0.92, look, light);
  if (light.on > 0.02)
    cord(
      pen,
      [
        [0, -30.4],
        [-0.2, -33],
        [0.4, -34],
      ],
      INK,
      0.8,
    );
  // A thread of smoke from the wick that has just gone out.
  const out = look.is('dark');
  faded(pen, out * 0.7, () => {
    const sway = Math.sin(look.time * 1.7);
    cord(
      pen,
      [
        [0.9, -35.6],
        [-1 + sway, -38.6],
        [1.6 - sway, -42],
        [-0.4 + sway, -45],
        [1, -47.6],
      ],
      stuff.thread ? WARM[2] : WARM[1],
      0.8,
    );
  });
};
