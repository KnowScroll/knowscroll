import { cuts, dot, line, type Spot } from '../../pen/marks.js';
import { ease } from '../../pen/numbers.js';
import type { Pen } from '../../pen/pen.js';
import { INK, PAPER } from '../../pen/tones.js';
import { sweeps } from '../carve.js';
import { cord, faded, piece, stuffOf, threadGlow, turned, type Stuff } from '../kit.js';
import type { DrawThing } from '../look.js';

/** A claw hammer, its head's middle at 0,0, the face toward +y and the handle running to the left. */
function drawHammer(pen: Pen, stuff: Stuff): void {
  const { cut } = stuff;
  // The ash handle, waisted and swelling to the grip.
  piece(
    pen,
    [
      [-4, -2.8],
      [-20, -2.2],
      [-34, -3.2],
      [-45, -4],
      [-47, -1],
      [-46, 3],
      [-34, 3.2],
      [-20, 2.2],
      [-4, 2.8],
    ],
    stuff,
    0.15,
  );
  for (let turn = 0; turn < 5; turn += 1)
    line(
      pen,
      [
        [-43 + turn * 2.8, 3],
        [-41 + turn * 2.8, -3.4],
      ],
      cut,
      0.7,
    );
  cuts(pen, cut, [[-27, -0.6, 21, 0.45]]);
  // The steel head, unlike any blade: a long claw hooked back over the handle above, a narrow neck and a round, flat face below.
  const steel: readonly (readonly Spot[])[] = [
    [
      [-4, -7],
      [-3.4, -11],
      [-7, -12.8],
      [-12.6, -11.4],
      [-10.4, -15.6],
      [-4, -17.6],
      [2.4, -15.6],
      [5.6, -10.6],
      [5.4, -5],
    ],
    [
      [-4, -7],
      [5.4, -7],
      [5.4, 3.6],
      [3.4, 5.4],
      [3.4, 7.6],
      [6.4, 8],
      [6.4, 13],
      [-4.4, 13],
      [-4.4, 8],
      [-1.4, 7.6],
      [-1.4, 5.4],
      [-4, 3.6],
    ],
  ];
  for (const part of steel) piece(pen, part, stuff, 0.1);
  line(
    pen,
    [
      [-4, 9.6],
      [6, 9.6],
    ],
    cut,
    0.8,
  );
  // The split of the claw, and the wedge that holds the head on the handle.
  line(
    pen,
    [
      [-12, -11.8],
      [-6, -15],
      [-1, -14],
    ],
    cut,
    0.9,
  );
  dot(pen, 0.8, -1.6, 1.4, stuff.thread ? INK : PAPER);
  sweeps(pen, stuff.thread ? PAPER : cut, [[[3.8, -11], [4, -6], [3.6, 0], 0.8]]);
}

/** A hammer lying ready, or driving a nail: it rises slowly and comes down fast. */
export const hammer: DrawThing = (pen, look) => {
  const stuff = stuffOf(look);
  const striking = look.is('striking');
  // One stroke: up slowly, down fast, rest on the nail. With time at rest it is at the top, about to fall.
  const phase = (look.time * 1.25 + 0.55) % 1;
  const lifted = phase < 0.6 ? ease(0, 0.6, phase) : 1 - ease(0.6, 0.76, phase);
  threadGlow(pen, stuff, -4, -14, 40);
  faded(pen, striking, () => {
    // The nail stands in a block, a little further in with each blow.
    piece(
      pen,
      [
        [8, 0],
        [9, -8],
        [31, -8],
        [32, 0],
      ],
      { ...stuff, body: INK, thread: false },
      0.3,
    );
    cuts(pen, stuff.thread ? PAPER : stuff.cut, [[12, -4.6, 15, 0.45]]);
    line(
      pen,
      [
        [20, -8],
        [20, -13],
      ],
      INK,
      2,
    );
    line(
      pen,
      [
        [17, -13.6],
        [23, -13.6],
      ],
      INK,
      2,
    );
  });
  // Lying flat it rests on the side of its head; striking, it pivots about the grip.
  const lying = 1 - striking;
  const angle = -lifted * 0.62;
  turned(pen, lying * 14 + striking * -22, lying * -9 + striking * -27, striking * angle, () => {
    pen.translate(striking * 42, 0);
    pen.scale(1, lying * 0.75 + striking);
    drawHammer(pen, stuff);
  });
  const hit = striking * (phase > 0.74 && phase < 0.92 ? 1 : 0);
  faded(pen, hit, () => {
    for (const [dx, dy] of [
      [-11, -4],
      [-9, -11],
      [11, -4],
      [9, -11],
    ] as const)
      cord(
        pen,
        [
          [20 + dx * 0.6, -15 + dy * 0.6],
          [20 + dx, -15 + dy],
          [20 + dx * 1.3, -15 + dy * 1.3],
        ],
        INK,
        1.3,
      );
  });
};
