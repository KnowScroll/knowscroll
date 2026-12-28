import { line, shape, type Spot } from '../../pen/marks.js';
import type { Pen } from '../../pen/pen.js';
import { INK, PAPER, WARM } from '../../pen/tones.js';
import { cord, stuffOf, threadGlow } from '../kit.js';
import type { DrawThing } from '../look.js';

/** The thread through the eye: in at one side, out at the other and away in two loose lines. */
function strand(pen: Pen, spots: readonly Spot[], colour: string, edged: boolean): void {
  if (edged) cord(pen, spots, INK, 2.8);
  cord(pen, spots, colour, 1.4);
}

/** A sewing needle with its thread. The needle is bright steel; the thread is what shows it from far off. */
export const needle: DrawThing = (pen, look) => {
  const stuff = stuffOf(look);
  const colour = stuff.thread ? stuff.body : INK;
  threadGlow(pen, stuff, 0, -7, 46);
  // The far end of the thread lies behind the eye.
  strand(
    pen,
    [
      [-37, -7.6],
      [-33, -12.6],
      [-22, -13.6],
      [-10, -10],
      [0, -2],
      [14, -1.6],
      [26, -4.4],
      [36, -2.6],
      [44, -4],
    ],
    colour,
    stuff.thread,
  );
  const steel: readonly Spot[] = [
    [45, -6.6],
    [24, -9.4],
    [-32, -10.6],
    [-40, -10],
    [-43, -7.6],
    [-40, -5],
    [-32, -4.6],
    [24, -5],
  ];
  shape(pen, steel, PAPER, 0);
  line(pen, [...steel, steel[0]!], INK, 1.1);
  line(
    pen,
    [
      [-28, -6],
      [30, -6.2],
    ],
    WARM[1],
    1,
  );
  // The eye.
  shape(
    pen,
    [
      [-39, -7.6],
      [-37, -8.8],
      [-31, -8.8],
      [-29.6, -7.6],
      [-31, -6.4],
      [-37, -6.4],
    ],
    INK,
    0,
  );
  strand(
    pen,
    [
      [-37, -7.6],
      [-42, -3.4],
      [-36, -1],
      [-24, -2.6],
      [-18, -1],
      [-10, -1.4],
    ],
    colour,
    stuff.thread,
  );
  strand(
    pen,
    [
      [-35, -7.6],
      [-32, -7.4],
    ],
    colour,
    false,
  );
};
