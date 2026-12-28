import { blob, box, cuts, line, shape } from '../../pen/marks.js';
import type { Pen } from '../../pen/pen.js';
import type { Tones } from '../../pen/tones.js';

/** A cone of stone with a hole in its top, and the pale crust the water has left round it. */
export function drawMound(pen: Pen, { ink, cut }: Tones, water: string): void {
  shape(
    pen,
    [
      [-46, 0],
      [-35, -7],
      [-29, -7],
      [-21, -17],
      [-15, -18],
      [-10, -27],
      [-4, -22],
      [3, -23],
      [9, -27],
      [15, -18],
      [23, -16],
      [29, -8],
      [37, -6],
      [46, 0],
    ],
    ink,
    0.5,
  );
  line(
    pen,
    [
      [-10, -26],
      [-4, -21],
      [3, -22],
      [9, -26],
    ],
    water,
    2,
  );
  // The crust in steps down the sides, and the edges of the stones.
  for (const [x, y, wide] of [
    [-20, -16, 9],
    [-33, -6.6, 8],
    [13, -18, 9],
    [28, -7.6, 8],
  ] as const)
    cuts(pen, water, [[x, y, wide, 0.9, 0.04]]);
  cuts(pen, cut, [
    [-39, -2.4, 15, 0.8, -0.2],
    [-17, -11, 10, 0.7, -0.9],
    [8, -15, 12, 0.7, 0.9],
    [19, -8, 13, 0.8, 0.3],
    [-8, -5, 14, 0.6, 0.05],
    [-2, -17, 8, 0.6, 1.5],
  ]);
}

/** A round stone basin on a short foot, seen from a little above, full of water, with a spout in its middle. */
export function drawBasin(pen: Pen, { ink, cut }: Tones, water: string, time: number): void {
  shape(
    pen,
    [
      [-13, 0],
      [-7, -5],
      [-9, -10],
      [9, -10],
      [7, -5],
      [13, 0],
    ],
    ink,
    0.3,
  );
  blob(
    pen,
    [
      [-46, -22],
      [-38, -12],
      [-20, -8],
      [20, -8],
      [38, -12],
      [46, -22],
    ],
    ink,
  );
  pen.beginPath();
  pen.ellipse(0, -22, 47, 6, 0, 0, Math.PI * 2);
  pen.fill(ink);
  pen.beginPath();
  pen.ellipse(0, -22, 42, 3.8, 0, 0, Math.PI * 2);
  pen.fill(water);
  const ripple = Math.sin(time * 2.4) * 3;
  cuts(pen, ink, [
    [-33 + ripple, -22, 17, 0.6, 0.03],
    [11 - ripple, -21, 20, 0.6, -0.03],
  ]);
  box(pen, -3, -30, 6, 8, ink, 0.2);
  cuts(pen, cut, [
    [-33, -14, 20, 0.8, 0.22],
    [12, -11, 24, 0.8, -0.2],
    [-42, -20, 14, 0.6, 0.45],
  ]);
}

/** A water main lying on the ground, torn open in the middle with its lips bent up. */
export function drawPipe(pen: Pen, { ink }: Tones, water: string): void {
  blob(
    pen,
    [
      [-40, 1],
      [-26, -3],
      [0, -1],
      [28, -3],
      [44, 1],
    ],
    water,
  );
  for (const side of [-1, 1]) {
    pen.save();
    pen.scale(side, 1);
    shape(
      pen,
      [
        [50, -14],
        [17, -14],
        [13, -27],
        [11, -15],
        [2, -22],
        [6, -11],
        [0, -7],
        [9, -5],
        [6, -2],
        [50, -2],
      ],
      ink,
      0.2,
    );
    // The light along the round of the pipe, and a narrow flange where two lengths meet.
    line(
      pen,
      [
        [14, -10.6],
        [50, -10.6],
      ],
      water,
      1.8,
    );
    box(pen, 31, -17, 5, 17, ink, 0.3);
    line(
      pen,
      [
        [32.4, -15],
        [32.4, -3],
      ],
      water,
      0.9,
    );
    pen.restore();
  }
}
