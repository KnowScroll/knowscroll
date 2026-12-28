import { blob, cuts, dot, ring, shape } from '../../pen/marks.js';
import { TAU } from '../../pen/numbers.js';
import type { Pen } from '../../pen/pen.js';
import { INK, PAPER } from '../../pen/tones.js';
import { sweeps } from '../carve.js';
import { cord, faded, piece, round, stuffOf, threadGlow, type Stuff } from '../kit.js';
import type { DrawThing } from '../look.js';

/** The bow: three rounded leaves of iron round a hole each, as old keys have. `lean` squeezes it as it turns on its axle. */
function drawBow(pen: Pen, stuff: Stuff, lean: number): void {
  const { cut } = stuff;
  pen.save();
  pen.translate(-19, -12);
  pen.scale(1, lean);
  for (const [x, y] of [
    [-4.6, -5.4],
    [-4.6, 5.4],
    [-7.4, 0],
  ] as const) {
    for (const [width, colour] of stuff.thread
      ? ([
          [5.4, INK],
          [3.8, stuff.body],
        ] as const)
      : ([[4.6, stuff.body]] as const)) {
      ring(pen, x, y, 4.4, width, colour);
    }
  }
  round(
    pen,
    [
      [-4.6, 0],
      [0, -4.4],
      [8, -2.4],
      [8, 2.4],
      [0, 4.4],
    ],
    stuff,
  );
  sweeps(pen, cut, [
    [[-10, -7.6], [-6, -10.4], [-1.6, -8.4], 0.8],
    [[-12, -1], [-11.4, -4], [-8, -4.6], 0.6],
    [[-3, -2.2], [1, -3], [6, -1.8], 0.6],
  ]);
  pen.restore();
}

/** The shank with its collars and the bit, cut with the wards of one lock only. */
function drawShank(pen: Pen, stuff: Stuff, bit: number): void {
  const { cut } = stuff;
  // The bit hangs below the shank and comes round it as the key turns.
  pen.save();
  pen.translate(0, -12);
  pen.scale(1, bit);
  piece(
    pen,
    [
      [13, 1],
      [13, 11.6],
      [17.4, 11.6],
      [17.4, 8.4],
      [20, 8.4],
      [20, 11.6],
      [27, 11.6],
      [27, 7],
      [23.6, 7],
      [23.6, 4.6],
      [27, 4.6],
      [27, 1],
    ],
    stuff,
    0.15,
  );
  cuts(pen, cut, [[14.4, 3, 6.4, 0.4, Math.PI / 2]]);
  pen.restore();
  piece(
    pen,
    [
      [-12, -14.2],
      [28, -14],
      [30, -12],
      [28, -10],
      [-12, -9.8],
    ],
    stuff,
    0.15,
  );
  for (const x of [-10.4, -6.8, 9])
    piece(
      pen,
      [
        [x, -15.6],
        [x + 2.4, -15.6],
        [x + 2.4, -8.4],
        [x, -8.4],
      ],
      stuff,
      0.1,
    );
  cuts(pen, cut, [
    [-3, -13, 11, 0.45],
    [11.6, -13, 14, 0.45],
  ]);
}

/** The brass plate of a keyhole, seen as the key goes into it. */
function drawPlate(pen: Pen, stuff: Stuff): void {
  const cut = stuff.thread ? PAPER : stuff.cut;
  blob(
    pen,
    [
      [24, -23],
      [30, -19],
      [32, -12],
      [30, -5],
      [24, -1],
      [20, -6],
      [19, -12],
      [20, -18],
    ],
    INK,
  );
  cord(
    pen,
    [
      [24, -20.4],
      [28.4, -17],
      [29.8, -12],
      [28.4, -7],
      [24, -3.6],
    ],
    cut,
    0.7,
  );
  dot(pen, 24, -19, 0.9, cut);
  dot(pen, 24, -5, 0.9, cut);
}

/** An old iron key lying on its side; turning, it is in its keyhole and the bit comes round. */
export const key: DrawThing = (pen, look) => {
  const stuff = stuffOf(look);
  const turning = look.is('turning');
  threadGlow(pen, stuff, 0, -12, 40);
  // At rest of time it is caught part of the way round, so that it reads as turning in a still.
  const angle = (look.time * 2.4 + 1.1) * turning;
  const lean = 1 - (1 - Math.abs(Math.cos(angle))) * 0.62 * turning;
  faded(pen, turning, () => drawPlate(pen, stuff));
  drawShank(pen, stuff, Math.cos(angle) * turning + (1 - turning));
  drawBow(pen, stuff, lean);
  faded(pen, turning, () => {
    // Two swift strokes round the shank, each with its head.
    const colour = stuff.thread ? INK : stuff.body;
    for (const side of [-1, 1]) {
      pen.beginPath();
      pen.arc(2, -12, 9.6, side > 0 ? 0.55 : Math.PI + 0.55, side > 0 ? 2.3 : Math.PI + 2.3);
      pen.stroke(colour, 1.2);
      const end = (side > 0 ? 2.3 : Math.PI + 2.3) % TAU;
      const tip = [2 + Math.cos(end) * 9.6, -12 + Math.sin(end) * 9.6] as const;
      shape(
        pen,
        [
          [tip[0] + Math.cos(end + 1.57) * 3.6, tip[1] + Math.sin(end + 1.57) * 3.6],
          [tip[0] + Math.cos(end) * 2.2, tip[1] + Math.sin(end) * 2.2],
          [tip[0] - Math.cos(end) * 2.2, tip[1] - Math.sin(end) * 2.2],
        ],
        colour,
        0,
      );
    }
  });
};
