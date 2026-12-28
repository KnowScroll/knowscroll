import { cuts, dot, line, shape } from '../../pen/marks.js';
import { ramp } from '../../pen/numbers.js';
import type { Pen } from '../../pen/pen.js';
import type { Tones } from '../../pen/tones.js';
import { sweeps } from '../carve.js';
import { cord } from '../kit.js';
import type { DrawThing } from '../look.js';

/** A chair from the side: a curved back with two rails, the seat, turned legs with a stretcher between them. */
function drawChair(pen: Pen, tones: Tones): void {
  const { ink, cut } = tones;
  // The far legs and far post of the back.
  cord(
    pen,
    [
      [-6, -3],
      [-7, -30],
      [-9, -48],
      [-8, -61],
    ],
    ink,
    3,
  );
  line(
    pen,
    [
      [13, -32],
      [15.6, -3],
    ],
    ink,
    3,
  );
  // The near back post runs from the floor to the crest in one bent piece.
  cord(
    pen,
    [
      [-15, -1.4],
      [-11.6, -16],
      [-11, -32],
      [-14, -48],
      [-13.4, -62],
    ],
    ink,
    4.4,
  );
  shape(
    pen,
    [
      [-17.4, -66],
      [-7, -64.6],
      [-6.6, -58],
      [-16.4, -59],
    ],
    ink,
    0.3,
  );
  shape(
    pen,
    [
      [-15, -52],
      [-8, -51],
      [-8.4, -46],
      [-14.6, -47],
    ],
    ink,
    0.3,
  );
  line(
    pen,
    [
      [-12, -46],
      [-10.4, -34],
    ],
    ink,
    2,
  );
  // The seat, the front leg and the stretchers.
  shape(
    pen,
    [
      [-13.4, -34.6],
      [15, -34.6],
      [16.6, -31.6],
      [15.4, -29],
      [-12.6, -29],
    ],
    ink,
    0.3,
  );
  shape(
    pen,
    [
      [9.6, -29],
      [13.6, -29],
      [13, -18],
      [14.4, -15],
      [12.6, -12],
      [12.4, 0],
      [10, 0],
      [9.8, -12],
      [8.6, -15],
      [10.2, -18],
    ],
    ink,
    0.15,
  );
  line(
    pen,
    [
      [-11.4, -13],
      [11, -12],
    ],
    ink,
    2.4,
  );
  line(
    pen,
    [
      [-7, -20],
      [13.4, -20],
    ],
    ink,
    1.6,
  );
  sweeps(pen, cut, [
    [[-13, -3], [-9.6, -18], [-9.6, -31], 0.6],
    [[-11.6, -36], [-13.6, -48], [-13, -61], 0.6],
    [[-16, -63.6], [-12, -62.8], [-8, -62.4], 0.7],
    [[-10, -32.6], [2, -33], [14, -32.6], 0.7],
  ]);
  cuts(pen, cut, [
    [11.4, -3, 8, 0.4, -1.57],
    [-13.6, -49.4, 4.4, 0.4],
  ]);
  dot(pen, -7.6, -61.6, 0.8, cut);
}

/** Standing, or thrown over onto its back with its legs in the air. */
export const chair: DrawThing = (pen, look) => {
  const fallen = ramp(0, 1, look.is('fallen'));
  // It goes over backward about the foot of its back leg, and ends lying on its back, in the middle of its place.
  const eased = fallen * fallen * (3 - 2 * fallen);
  pen.save();
  pen.translate(-15 + eased * 46, -eased * 2.4);
  pen.rotate(-eased * 1.62);
  pen.translate(15, 0);
  drawChair(pen, look.tones);
  pen.restore();
  if (fallen > 0.9)
    cuts(pen, look.tones.ink, [
      [14, -12, 9, 0.9, -0.9],
      [18, -7, 7, 0.8, -0.35],
    ]);
};
