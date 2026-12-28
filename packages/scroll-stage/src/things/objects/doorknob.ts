import { cuts, dot, ring } from '../../pen/marks.js';
import { TAU } from '../../pen/numbers.js';
import { INK, PAPER } from '../../pen/tones.js';
import { sweeps } from '../carve.js';
import { disc, piece, round, stuffOf, threadGlow } from '../kit.js';
import type { DrawThing } from '../look.js';

/** A turned brass doorknob on its rose, with the square spindle behind, as it lies loose on a table. */
export const doorknob: DrawThing = (pen, look) => {
  const stuff = stuffOf(look);
  const { cut } = stuff;
  threadGlow(pen, stuff, 0, -22, 36);
  // The spindle, then the rose as a plate seen at a slant, the neck and the knob.
  piece(
    pen,
    [
      [-23, -21],
      [-10, -21],
      [-10, -15],
      [-23, -15],
    ],
    stuff,
    0.1,
  );
  cuts(pen, cut, [[-21, -19, 9, 0.5]]);
  pen.beginPath();
  pen.ellipse(-9, -18, 6.4, 18, 0, 0, TAU);
  pen.fill(stuff.thread ? stuff.mid : INK);
  pen.stroke(INK, 1.2);
  pen.beginPath();
  pen.ellipse(-9, -18, 3.8, 13.6, 0, 0, TAU);
  pen.stroke(stuff.thread ? INK : cut, 0.7);
  dot(pen, -9, -33, 1.1, stuff.thread ? INK : cut);
  dot(pen, -9, -3, 1.1, stuff.thread ? INK : cut);
  round(
    pen,
    [
      [-6, -24],
      [2, -22],
      [7, -23],
      [7, -13],
      [2, -14],
      [-6, -12],
    ],
    stuff,
  );
  disc(pen, 10, -18, 14, stuff);
  ring(pen, 10, -18, 9.6, 0.7, cut);
  ring(pen, 12, -18, 4.4, 0.7, cut);
  dot(pen, 12, -18, 1.4, stuff.thread ? INK : cut);
  sweeps(pen, stuff.thread ? PAPER : cut, [
    [[0.4, -22], [2.6, -28], [9, -30], 2.2],
    [[21, -13], [18, -7.6], [12, -6], 0.8],
  ]);
};
