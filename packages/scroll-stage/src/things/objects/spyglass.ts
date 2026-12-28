import { cuts, dot, line, ring, shape } from '../../pen/marks.js';
import { ramp } from '../../pen/numbers.js';
import type { Pen } from '../../pen/pen.js';
import { INK, PAPER } from '../../pen/tones.js';
import { sweeps } from '../carve.js';
import { cord, piece, stuffOf, threadGlow, turned, type Stuff } from '../kit.js';
import type { DrawThing } from '../look.js';

/** The tube of a telescope about its pivot: draw tubes that step down to the eye, a dew cap round the great lens. */
function drawTube(pen: Pen, stuff: Stuff): void {
  const { cut } = stuff;
  piece(
    pen,
    [
      [-52, -2.8],
      [-36, -2.8],
      [-36, 2.8],
      [-52, 2.8],
    ],
    stuff,
    0.1,
  );
  piece(
    pen,
    [
      [-37, -4.4],
      [-18, -4.4],
      [-18, 4.4],
      [-37, 4.4],
    ],
    stuff,
    0.1,
  );
  piece(
    pen,
    [
      [-19, -6.2],
      [42, -7.4],
      [42, 7.4],
      [-19, 6.2],
    ],
    stuff,
    0.1,
  );
  piece(
    pen,
    [
      [41, -9.4],
      [56, -9.8],
      [56, 9.8],
      [41, 9.4],
    ],
    stuff,
    0.15,
  );
  piece(
    pen,
    [
      [-55, -4],
      [-51, -4],
      [-51, 4],
      [-55, 4],
    ],
    stuff,
    0.1,
  );
  for (const [x, half] of [
    [-36, 4.4],
    [-18, 6.2],
    [4, 6.6],
    [26, 7],
  ] as const) {
    line(
      pen,
      [
        [x, -half],
        [x, half],
      ],
      cut,
      0.9,
    );
    line(
      pen,
      [
        [x + 2.4, -half],
        [x + 2.4, half],
      ],
      cut,
      0.45,
    );
  }
  pen.beginPath();
  pen.ellipse(56, 0, 2.6, 9.8, 0, 0, Math.PI * 2);
  pen.fill(INK);
  pen.stroke(stuff.thread ? stuff.body : cut, 0.8);
  sweeps(pen, stuff.thread ? PAPER : cut, [
    [[-14, -3.6], [10, -4.6], [38, -4.4], 1.1],
    [[-34, -2.4], [-28, -2.6], [-22, -2.4], 0.6],
    [[44, -5.6], [49, -6.4], [54, -5.8], 0.9],
  ]);
}

/** A telescope on its tripod, level, or swung up to the sky. */
export const spyglass: DrawThing = (pen, look) => {
  const stuff = stuffOf(look);
  const { cut } = stuff;
  const raised = ramp(0, 1, look.is('raised'));
  threadGlow(pen, stuff, 0, -54, 62);
  // Three legs, the middle one going back, held by a brace.
  cord(
    pen,
    [
      [0, -48],
      [2, -26],
      [3, -3],
    ],
    INK,
    3,
  );
  for (const side of [-1, 1]) {
    shape(
      pen,
      [
        [side * 1, -49],
        [side * 4.4, -49],
        [side * 25, -1],
        [side * 22, 0],
      ],
      INK,
      0.2,
    );
    cuts(pen, PAPER, [[side * 6, -40, 14, 0.4, Math.PI / 2 - side * 0.42]]);
  }
  line(
    pen,
    [
      [-13, -22],
      [2.6, -26],
      [13, -22],
    ],
    INK,
    1.4,
  );
  piece(
    pen,
    [
      [-4, -54],
      [4, -54],
      [5, -46],
      [-5, -46],
    ],
    stuff,
    0.1,
  );
  turned(pen, 0, -57, -raised * 0.5, () => {
    drawTube(pen, stuff);
    ring(pen, 0, 8, 3, 1.6, INK);
  });
  dot(pen, 0, -53, 2, stuff.thread ? INK : cut);
};
