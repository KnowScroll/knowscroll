import { blob, cuts, dot, line, ring, shape, type Spot } from '../../pen/marks.js';
import type { Pen } from '../../pen/pen.js';
import type { Tones } from '../../pen/tones.js';
import type { Joints } from './skeleton.js';

/** The tall curved shield of a legion: an upright slab from shin to shoulder, with a boss and a bright rim. */
function scutum(pen: Pen, { ink, cut, paper }: Tones): void {
  const spots: readonly Spot[] = [
    [1.6, -13],
    [6, -13.8],
    [10.2, -12.4],
    [10.8, 0],
    [10.2, 11.4],
    [6, 12.6],
    [1.6, 11.6],
    [1, 0],
  ];
  shape(pen, spots, ink, 0.15);
  line(pen, [...spots, spots[0]!], paper, 0.8);
  line(
    pen,
    [
      [6, -12.6],
      [6, 11.4],
    ],
    cut,
    0.6,
  );
  dot(pen, 6, -0.8, 2, paper);
  dot(pen, 6, -0.8, 0.8, ink);
  cuts(pen, cut, [
    [5.4, -4, 7, 0.45, -2.3],
    [6.6, -4, 7, 0.45, -0.84],
    [5.4, 2.4, 7, 0.45, 2.3],
    [6.6, 2.4, 7, 0.45, 0.84],
  ]);
}

/** A knight's shield: flat at the top, drawn to a point, with a pale band across it. */
function heater(pen: Pen, { ink, paper, mid }: Tones): void {
  const spots: readonly Spot[] = [
    [-9.4, -10],
    [0.6, -10],
    [0.4, -3.4],
    [-1.4, 1.6],
    [-4.4, 5],
    [-7.4, 1.6],
    [-9.2, -3.4],
  ];
  shape(pen, spots, paper, 0.15);
  line(pen, [...spots, spots[0]!], ink, 1.1);
  // A chevron: the plainest of arms, and one that no people carries today.
  shape(
    pen,
    [
      [-9, -2.6],
      [-4.4, -7],
      [0.2, -2.6],
      [-0.6, 0],
      [-4.4, -3.6],
      [-8.2, 0],
    ],
    ink,
    0,
  );
  ring(pen, -4.4, -7.8, 0.7, 0.5, mid);
}

/** A shield belongs to the body: it leans and lies down with it. */
export function drawShield(pen: Pen, joints: Joints, kind: 'scutum' | 'heater', tones: Tones): void {
  pen.save();
  pen.translate(joints.hip[0], joints.hip[1]);
  pen.rotate(joints.spine);
  if (kind === 'scutum') scutum(pen, tones);
  else heater(pen, tones);
  pen.restore();
}

/** A pack on the back, with its strap over the shoulder. */
export function backpack(pen: Pen, { ink, cut }: Tones): void {
  blob(
    pen,
    [
      [-2.6, -12.4],
      [-7.6, -11.4],
      [-8.6, -6],
      [-7.4, -2],
      [-3, -2.4],
    ],
    ink,
  );
  line(
    pen,
    [
      [-3.6, -11.8],
      [-3.4, -2.6],
    ],
    cut,
    0.6,
  );
  line(
    pen,
    [
      [-3.4, -12.4],
      [1.2, -11.6],
      [1.6, -7],
    ],
    cut,
    0.9,
  );
  cuts(pen, cut, [[-7.6, -6, 3.8, 0.45, 0.05]]);
}
