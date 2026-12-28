import { cuts, dot, line, ring, shape, type Spot } from '../../pen/marks.js';
import { TAU } from '../../pen/numbers.js';
import type { Pen } from '../../pen/pen.js';
import { INK, PAPER, WARM } from '../../pen/tones.js';
import { cord, piece, stuffOf, turned, type Stuff } from '../kit.js';
import type { DrawThing } from '../look.js';
import { pin, polar } from './linkage.js';

const FOOT: Spot = [-34, -124];
const HEAD: Spot = [58, -206];
const MAST: Spot = [-40, -184];
const DRUM: Spot = [-36, -62];
const DRUM_RADIUS = 10;

/** A girder of two chords laced together, from `from` to `to`, `wide` at the start and `narrow` at the end. */
function lattice(pen: Pen, from: Spot, to: Spot, wide: number, narrow: number, stuff: Stuff): void {
  const angle = Math.atan2(to[1] - from[1], to[0] - from[0]) + Math.PI / 2;
  const chord = (side: number): readonly [Spot, Spot] => [
    polar(from, angle, (side * wide) / 2),
    polar(to, angle, (side * narrow) / 2),
  ];
  const [left, right] = [chord(-1), chord(1)];
  const along = (pair: readonly [Spot, Spot], share: number): Spot => [
    pair[0][0] + (pair[1][0] - pair[0][0]) * share,
    pair[0][1] + (pair[1][1] - pair[0][1]) * share,
  ];
  const bays = Math.round(Math.hypot(to[0] - from[0], to[1] - from[1]) / 15);
  const lacing: Spot[] = [];
  for (let bay = 0; bay <= bays; bay += 1) lacing.push(along(bay % 2 === 0 ? left : right, bay / bays));
  const colour = stuff.thread ? stuff.body : INK;
  if (stuff.thread) for (const pair of [left, right]) line(pen, pair, INK, 5.4);
  if (stuff.thread) line(pen, lacing, INK, 3.6);
  line(pen, lacing, colour, 2);
  for (const pair of [left, right]) line(pen, pair, colour, 3.6);
  line(pen, [left[0], left[1]], stuff.thread ? PAPER : stuff.cut, 0.6);
}

/** The base on its bolts, the tower and the tail with its weight. */
function tower(pen: Pen, stuff: Stuff): void {
  const { cut } = stuff;
  piece(
    pen,
    [
      [-74, -10],
      [10, -10],
      [14, 0],
      [-78, 0],
    ],
    stuff,
    0.3,
  );
  for (let x = -68; x <= 4; x += 12) dot(pen, x, -5, 1.4, cut);
  lattice(pen, [-32, -10], FOOT, 46, 24, stuff);
  lattice(pen, FOOT, MAST, 20, 8, stuff);
  // The platform, the tail and the counterweight.
  piece(
    pen,
    [
      [-78, -128],
      [-16, -128],
      [-16, -120],
      [-78, -120],
    ],
    stuff,
    0.2,
  );
  piece(
    pen,
    [
      [-84, -150],
      [-58, -150],
      [-58, -126],
      [-84, -126],
    ],
    stuff,
    0.3,
  );
  for (const y of [-144, -136])
    line(
      pen,
      [
        [-82, y],
        [-60, y],
      ],
      cut,
      0.8,
    );
  // The driver's cabin.
  piece(
    pen,
    [
      [-30, -152],
      [-12, -152],
      [-8, -128],
      [-32, -128],
    ],
    stuff,
    0.2,
  );
  shape(
    pen,
    [
      [-25, -147],
      [-15, -147],
      [-12.6, -136],
      [-26, -136],
    ],
    PAPER,
    0.1,
  );
  line(
    pen,
    [
      [-35, -153],
      [-9, -153],
    ],
    INK,
    3,
  );
}

/** The winch: a drum wound with rope, a great gear on it and the pinion that drives it. */
function winch(pen: Pen, turn: number, stuff: Stuff): void {
  const { cut } = stuff;
  const toothed = (x: number, y: number, radius: number, teeth: number, angle: number): void => {
    dot(pen, x, y, radius, INK);
    for (let tooth = 0; tooth < teeth; tooth += 1)
      line(
        pen,
        [
          polar([x, y], angle + (tooth / teeth) * TAU, radius - 1),
          polar([x, y], angle + (tooth / teeth) * TAU, radius + 2.6),
        ],
        INK,
        3,
      );
    ring(pen, x, y, radius * 0.7, 0.8, cut);
    for (let spoke = 0; spoke < 4; spoke += 1)
      line(pen, [[x, y], polar([x, y], angle + (spoke / 4) * TAU, radius * 0.7)], cut, 1);
    pin(pen, [x, y], radius * 0.24, stuff);
  };
  toothed(DRUM[0], DRUM[1], DRUM_RADIUS + 3, 16, turn);
  // The pinion turns the other way, as fast as its fewer teeth make it, with the crank handle on it.
  toothed(DRUM[0] - 22.6, DRUM[1] + 4, 6, 8, -turn * 2 + 0.2);
  const hand = polar([DRUM[0] - 22.6, DRUM[1] + 4], -turn * 2, 11);
  line(pen, [[DRUM[0] - 22.6, DRUM[1] + 4], hand], INK, 3);
  dot(pen, hand[0], hand[1], 2.8, INK);
}

/** The load: a bale of goods in a sling under the hook. */
function load(pen: Pen, [x, y]: Spot, stuff: Stuff): void {
  cord(
    pen,
    [
      [x - 18, y + 14],
      [x, y],
      [x + 18, y + 14],
    ],
    INK,
    1.4,
  );
  piece(
    pen,
    [
      [x - 20, y + 14],
      [x + 20, y + 14],
      [x + 20, y + 40],
      [x - 20, y + 40],
    ],
    stuff,
    0.5,
  );
  for (const across of [-9, 9])
    line(
      pen,
      [
        [x + across, y + 14],
        [x + across, y + 40],
      ],
      stuff.cut,
      1.2,
    );
  cuts(pen, stuff.cut, [
    [x - 17, y + 21, 14, 0.5],
    [x + 2, y + 33, 14, 0.5],
  ]);
}

/** A dockside crane: still, its load set down, or winding it up and letting it down. */
export const crane: DrawThing = (pen, look) => {
  const stuff = stuffOf(look);
  const lifting = look.is('lifting');
  // The load goes up and down slowly. At rest of time it is well off the ground.
  const rise = ((1 - Math.cos(look.time * 0.6 + 2.2)) / 2) * 98 * lifting;
  // The drum turns by exactly as much rope as it takes up.
  const turn = rise / DRUM_RADIUS;
  tower(pen, stuff);
  winch(pen, turn, stuff);
  lattice(pen, [FOOT[0] + 6, FOOT[1]], HEAD, 20, 8, stuff);
  // Stays from the masthead to the jib head and down to the tail.
  line(pen, [HEAD, MAST, [-74, -148]], INK, 1.8);
  pin(pen, MAST, 3.4, stuff);
  const hook: Spot = [HEAD[0] + 6, -44 - rise];
  const swing = Math.sin(look.time * 1.1) * 0.035 * lifting * (1 - rise / 130);
  // The rope: off the drum, over the pulley at the head of the jib and down to the hook.
  line(
    pen,
    [
      [DRUM[0], DRUM[1] - DRUM_RADIUS],
      [HEAD[0] - 4, HEAD[1] - 5],
    ],
    INK,
    1.5,
  );
  turned(pen, HEAD[0] + 6, HEAD[1], swing, () => {
    const down = hook[1] - HEAD[1];
    line(
      pen,
      [
        [0, 0],
        [0, down],
      ],
      INK,
      1.5,
    );
    piece(
      pen,
      [
        [-4, down - 6],
        [4, down - 6],
        [3, down + 2],
        [-3, down + 2],
      ],
      stuff,
      0.1,
    );
    cord(
      pen,
      [
        [0, down + 2],
        [0, down + 7],
        [4, down + 8],
        [4.6, down + 4],
      ],
      INK,
      2.2,
    );
    load(pen, [0, down + 4], stuff);
  });
  dot(pen, HEAD[0], HEAD[1], 8, INK);
  ring(pen, HEAD[0], HEAD[1], 5, 0.9, stuff.cut);
  for (let spoke = 0; spoke < 3; spoke += 1)
    line(pen, [HEAD, polar(HEAD, turn * 1.6 + (spoke / 3) * TAU, 5)], WARM[1], 1);
  pin(pen, HEAD, 2.2, stuff);
  pin(pen, [FOOT[0] + 6, FOOT[1]], 4.4, stuff);
};
