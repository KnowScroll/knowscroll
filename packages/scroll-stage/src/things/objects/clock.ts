import { blob, box, cuts, dot, ring, shape } from '../../pen/marks.js';
import type { Pen } from '../../pen/pen.js';
import { INK, PAPER } from '../../pen/tones.js';
import { sweeps } from '../carve.js';
import { cord, disc, piece, round, stuffOf, threadGlow, turned, type Stuff } from '../kit.js';
import type { DrawThing, Look } from '../look.js';
import { drawDial, drawTicks } from './clock-face.js';

/** An alarm clock: two bells with the hammer between them, a fat round case and two feet. */
function drawRound(pen: Pen, look: Look, stuff: Stuff): void {
  const { body, cut, light } = stuff;
  threadGlow(pen, stuff, 0, -30, 56);
  for (const side of [-1, 1]) {
    cord(
      pen,
      [
        [side * 12, -12],
        [side * 17, -4],
        [side * 20, -1],
      ],
      stuff.thread ? INK : body,
      4.4,
    );
    disc(pen, side * 20, -1.6, 2.6, stuff);
    turned(pen, side * 17, -53, side * 0.6, () => {
      round(
        pen,
        [
          [-12, 3],
          [-11, -3],
          [-6, -8],
          [0, -9.6],
          [6, -8],
          [11, -3],
          [12, 3],
          [0, 4.6],
        ],
        stuff,
      );
      sweeps(pen, cut, [[[-9, 0], [-7, -5.6], [-1, -7.4], 1.1]]);
      dot(pen, 0, -10.6, 2.1, INK);
    });
  }
  // The handle over the top and the hammer that beats between the bells.
  cord(
    pen,
    [
      [-13, -60],
      [-7, -67],
      [0, -68.4],
      [7, -67],
      [13, -60],
    ],
    INK,
    2.2,
  );
  cord(
    pen,
    [
      [0, -54],
      [0, -61],
    ],
    INK,
    1.8,
  );
  dot(pen, Math.sin(look.time * 26) * 0.4 * look.is('running'), -61.6, 2.7, INK);
  disc(pen, 0, -30, 27, stuff);
  ring(pen, 0, -30, 23.4, 1, cut);
  sweeps(pen, cut, [
    [[-24.6, -35], [-21, -50], [-7, -55], 1.6],
    [[-24, -22], [-18, -10], [-8, -6], 1.1],
    [[25, -28], [23, -18], [16, -11], 0.8],
  ]);
  const dial = { x: 0, y: -30, radius: 21 };
  drawDial(pen, dial, look);
  drawTicks(pen, dial, light === PAPER ? INK : body, look, 30);
}

/** A longcase clock: a hood with the dial, a waist with the pendulum behind glass, and a plinth. */
function drawTall(pen: Pen, look: Look, stuff: Stuff): void {
  const { cut } = stuff;
  threadGlow(pen, stuff, 0, -40, 52);
  piece(
    pen,
    [
      [-15, 0],
      [-15, -13],
      [15, -13],
      [15, 0],
      [11, 0],
      [9, -3],
      [-9, -3],
      [-11, 0],
    ],
    stuff,
  );
  piece(
    pen,
    [
      [-11, -12],
      [-10, -44],
      [10, -44],
      [11, -12],
    ],
    stuff,
  );
  piece(
    pen,
    [
      [-13.6, -13],
      [13.6, -13],
      [11.4, -16],
      [-11.4, -16],
    ],
    stuff,
  );
  piece(
    pen,
    [
      [-14, -43],
      [14, -43],
      [15, -47],
      [-15, -47],
    ],
    stuff,
  );
  // The hood, its two columns and the swan's neck on top.
  piece(
    pen,
    [
      [-13, -47],
      [-13, -65],
      [13, -65],
      [13, -47],
    ],
    stuff,
  );
  piece(
    pen,
    [
      [-15.6, -64],
      [15.6, -64],
      [13, -67],
      [-13, -67],
    ],
    stuff,
  );
  for (const side of [-1, 1])
    cord(
      pen,
      [
        [side * 13.6, -66.6],
        [side * 12, -70.6],
        [side * 7, -69],
        [side * 3.6, -68],
        [side * 3, -70],
      ],
      INK,
      1.9,
    );
  dot(pen, 0, -69.6, 1.9, INK);
  // The glass of the waist, the pendulum in it, and its weight.
  shape(
    pen,
    [
      [-6.6, -40],
      [-5, -42],
      [5, -42],
      [6.6, -40],
      [6.6, -19],
      [-6.6, -19],
    ],
    PAPER,
    0.2,
  );
  // Caught at the end of its swing when time stands still, so that it never looks stopped.
  const swing = Math.cos(look.time * 2.6) * 0.26 * look.is('running');
  turned(pen, 0, -42, swing, () => {
    box(pen, -0.6, 0, 1.2, 16, INK, 0);
    dot(pen, 0, 17, 4, INK);
    dot(pen, -1.2, 15.8, 0.9, PAPER);
  });
  cuts(pen, cut, [
    [-9, -16, 26, 0.55, -1.53],
    [9.2, -17, 24, 0.45, -1.6],
    [-11.4, -1.6, 6, 0.4, -1.57],
    [-8, -8, 16, 0.5],
    [-11.4, -62, 13, 0.5, 1.55],
    [11.6, -61, 12, 0.4, 1.6],
  ]);
  drawDial(pen, { x: 0, y: -56, radius: 8.6 }, look);
}

/** A pocket watch standing on its rim, the crown and ring on top and its chain run out on the table. */
function drawPocket(pen: Pen, look: Look, stuff: Stuff): void {
  const { cut, body } = stuff;
  threadGlow(pen, stuff, 0, -30, 54);
  // The chain, link by link, to the bar at its end.
  const links: readonly (readonly [number, number, number])[] = [
    [5, -63, 0.5],
    [10.4, -60.6, 0.3],
    [16, -59.6, 0.1],
    [21.6, -58, 0.5],
    [26, -54, 0.9],
    [28.6, -48.6, 1.3],
    [29.8, -42.6, 1.45],
    [30.4, -36.4, 1.55],
    [31, -30, 1.45],
    [31.8, -23.8, 1.4],
    [32, -17.6, 1.65],
    [31, -11.6, 1.95],
  ];
  links.forEach(([x, y, angle], index) =>
    turned(pen, x, y, angle, () => {
      pen.beginPath();
      pen.ellipse(0, 0, 3.6, index % 2 === 0 ? 2.1 : 0.7, 0, 0, Math.PI * 2);
      pen.stroke(stuff.thread ? body : INK, 1.3);
    }),
  );
  turned(pen, 29, -5, -0.5, () =>
    piece(
      pen,
      [
        [-6, -1.4],
        [6, -1.4],
        [6, 1.4],
        [-6, 1.4],
      ],
      stuff,
      0.2,
    ),
  );
  pen.beginPath();
  pen.arc(0, -61.6, 6, 0, Math.PI * 2);
  pen.stroke(stuff.thread ? body : INK, 2.4);
  piece(
    pen,
    [
      [-4.4, -59],
      [4.4, -59],
      [3.4, -52],
      [-3.4, -52],
    ],
    stuff,
    0.2,
  );
  cuts(pen, cut, [
    [-2.4, -58.4, 5.4, 0.4, 1.57],
    [0, -58.4, 5.4, 0.4, 1.57],
    [2.4, -58.4, 5.4, 0.4, 1.57],
  ]);
  disc(pen, 0, -28, 27, stuff);
  ring(pen, 0, -28, 23.6, 0.9, cut);
  sweeps(pen, cut, [
    [[-25, -32], [-21, -47], [-6, -53.4], 1.5],
    [[-23, -17], [-16, -6.4], [-4, -2.6], 1],
    [[24.8, -24], [22, -14], [14, -7], 0.8],
  ]);
  blob(
    pen,
    [
      [-6, -1],
      [0, -2.4],
      [6, -1],
      [0, 0.6],
    ],
    INK,
  );
  const dial = { x: 0, y: -28, radius: 21.4 };
  drawDial(pen, dial, look);
  drawTicks(pen, dial, stuff.thread ? body : INK, look, 31);
}

export const clock: DrawThing = (pen, look) => {
  const stuff = stuffOf(look);
  if (look.look === 'grandfather-clock') drawTall(pen, look, stuff);
  else if (look.look === 'pocket-watch') drawPocket(pen, look, stuff);
  else drawRound(pen, look, stuff);
};
