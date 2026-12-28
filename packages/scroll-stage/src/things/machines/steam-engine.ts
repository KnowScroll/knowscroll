import { box, bricks, cuts, dot, line, smoke, type Spot } from '../../pen/marks.js';
import type { Pen } from '../../pen/pen.js';
import { CREAM, INK, PAPER, WARM, YELLOW_RGB } from '../../pen/tones.js';
import { sweeps } from '../carve.js';
import { cord, faded, piece, stuffOf, type Stuff } from '../kit.js';
import type { DrawThing, Look } from '../look.js';
import { drawBeam, HALF, parallelMotion, PISTON_ROD, PIVOT } from './beam.js';
import { bar, flywheel, leverAngle, pin, polar } from './linkage.js';

const CYLINDER = -90;
const WHEEL: Spot = [102, -69];
const CRANK = 22;
/** The connecting rod is as long as it must be for the beam to lie level in the middle of its swing. */
const ROD = Math.hypot(PIVOT[0] + HALF - WHEEL[0], PIVOT[1] - WHEEL[1]);

/** The stone bed, the fluted column that carries the beam and the frames that carry the wheel. */
function frame(pen: Pen, stuff: Stuff): void {
  const { cut } = stuff;
  piece(
    pen,
    [
      [-148, -10],
      [148, -10],
      [148, 0],
      [-148, 0],
    ],
    stuff,
    0.4,
  );
  bricks(pen, { x: -146, y: -10, width: 292, height: 9 }, cut, 34, 5);
  // Column: base, shaft and capital, then the bearing block.
  piece(
    pen,
    [
      [-20, -10],
      [-14, -24],
      [14, -24],
      [20, -10],
    ],
    stuff,
    0.2,
  );
  piece(
    pen,
    [
      [-9, -24],
      [-7, -176],
      [7, -176],
      [9, -24],
    ],
    stuff,
    0.15,
  );
  for (const x of [-4, 0, 4])
    line(
      pen,
      [
        [x * 1.2, -30],
        [x, -170],
      ],
      cut,
      0.7,
    );
  for (const y of [-28, -100, -172])
    piece(
      pen,
      [
        [-12, y - 4],
        [12, y - 4],
        [12, y],
        [-12, y],
      ],
      stuff,
      0.15,
    );
  piece(
    pen,
    [
      [-9, -176],
      [-17, -192],
      [17, -192],
      [9, -176],
    ],
    stuff,
    0.15,
  );
  // The wheel stands on an A-frame.
  for (const side of [-1, 1])
    piece(
      pen,
      [
        [WHEEL[0] + side * 4, WHEEL[1]],
        [WHEEL[0] + side * 30, -10],
        [WHEEL[0] + side * 20, -10],
        [WHEEL[0] - side * 2, WHEEL[1] + 6],
      ],
      stuff,
      0.2,
    );
}

/** The cylinder, cut open down its front so that the piston is seen going up and down inside it. */
function cylinder(pen: Pen, piston: number, rising: boolean, look: Look, stuff: Stuff): void {
  const { cut } = stuff;
  const x = CYLINDER;
  piece(
    pen,
    [
      [x - 32, -30],
      [x + 32, -30],
      [x + 34, -10],
      [x - 34, -10],
    ],
    stuff,
    0.3,
  );
  bricks(pen, { x: x - 30, y: -29, width: 60, height: 18 }, cut, 16, 9);
  piece(
    pen,
    [
      [x - 25, -108],
      [x + 25, -108],
      [x + 25, -32],
      [x - 25, -32],
    ],
    stuff,
    0.15,
  );
  for (const y of [-112, -34])
    piece(
      pen,
      [
        [x - 30, y],
        [x + 30, y],
        [x + 30, y + 7],
        [x - 30, y + 7],
      ],
      stuff,
      0.15,
    );
  for (let bolt = -24; bolt <= 24; bolt += 12) for (const y of [-108.6, -30.6]) dot(pen, x + bolt, y, 1.2, cut);
  // The window into it, with steam on the side that is pushing.
  box(pen, x - 16, -102, 32, 66, stuff.thread ? PAPER : CREAM, 0.2);
  const working = look.is('working');
  faded(pen, working * 0.85, () => {
    const [from, to] = rising ? [piston + 5, -36] : [-102, piston - 5];
    for (let puff = 0; puff < 6; puff += 1) {
      const y = from + ((puff * 0.37 + look.time * 0.9) % 1) * Math.max(0, to - from - 8) + 4;
      if (to - from > 8) dot(pen, x - 9 + ((puff * 7) % 19), y, 4.4, WARM[0]);
    }
  });
  line(
    pen,
    [
      [x, piston - 4],
      [x, -102],
    ],
    INK,
    5,
  );
  box(pen, x - 16.6, piston - 5, 33.2, 10, stuff.body, 0.1);
  if (stuff.thread)
    line(
      pen,
      [
        [x - 16, piston - 5],
        [x + 16, piston - 5],
        [x + 16, piston + 5],
        [x - 16, piston + 5],
        [x - 16, piston - 5],
      ],
      INK,
      1,
    );
  line(
    pen,
    [
      [x - 15, piston - 1.4],
      [x + 15, piston - 1.4],
    ],
    cut,
    0.9,
  );
  line(
    pen,
    [
      [x - 15, piston + 1.6],
      [x + 15, piston + 1.6],
    ],
    cut,
    0.9,
  );
  line(
    pen,
    [
      [x - 16, -102],
      [x + 16, -102],
      [x + 16, -36],
      [x - 16, -36],
      [x - 16, -102],
    ],
    INK,
    2,
  );
  // The gland the rod passes through, the valve chest and the steam pipe from the boiler.
  piece(
    pen,
    [
      [x - 8, -120],
      [x + 8, -120],
      [x + 9, -112],
      [x - 9, -112],
    ],
    stuff,
    0.1,
  );
  piece(
    pen,
    [
      [x - 41, -100],
      [x - 25, -100],
      [x - 25, -44],
      [x - 41, -44],
    ],
    stuff,
    0.2,
  );
  cord(
    pen,
    [
      [x - 33, -100],
      [x - 36, -130],
      [x - 46, -138],
      [x - 58, -138],
    ],
    INK,
    8,
  );
  cord(
    pen,
    [
      [x - 34.6, -104],
      [x - 37.6, -128],
      [x - 47, -135.6],
      [x - 57, -135.6],
    ],
    cut,
    1,
  );
  cuts(pen, cut, [
    [x - 21.6, -48, 46, 0.7, -Math.PI / 2],
    [x - 37.4, -52, 40, 0.6, -Math.PI / 2],
  ]);
}

/** The flyball governor that keeps its speed: the faster it spins, the further the balls fly out. */
function governor(pen: Pen, turn: number, working: number, stuff: Stuff): void {
  const x = -38;
  line(
    pen,
    [
      [x, -10],
      [x, -100],
    ],
    INK,
    3.4,
  );
  piece(
    pen,
    [
      [x - 9, -10],
      [x - 5, -20],
      [x + 5, -20],
      [x + 9, -10],
    ],
    stuff,
    0.1,
  );
  const out = 7 + 9 * working;
  for (const phase of [0, Math.PI]) {
    const spin = Math.cos(turn * 2.4 + phase);
    const ball: Spot = [x + spin * out, -76 - 7 * working];
    bar(pen, [x, -96], ball, 2, stuff);
    line(pen, [ball, [x, -60]], INK, 1.2);
    dot(pen, ball[0], ball[1], 5.6, INK);
    dot(pen, ball[0], ball[1], 4.4, stuff.body);
    dot(pen, ball[0] - 1.4, ball[1] - 1.4, 1.1, PAPER);
  }
  pin(pen, [x, -96], 2.6, stuff);
  piece(
    pen,
    [
      [x - 4, -63],
      [x + 4, -63],
      [x + 4, -56],
      [x - 4, -56],
    ],
    stuff,
    0.1,
  );
}

/** The little pump the beam works on its way, which draws the water back to the boiler. */
function pump(pen: Pen, angle: number, stuff: Stuff): void {
  const top = polar(PIVOT, angle, 44);
  bar(pen, top, [44, -46], 2.8, stuff);
  piece(
    pen,
    [
      [36, -52],
      [52, -52],
      [52, -10],
      [36, -10],
    ],
    stuff,
    0.2,
  );
  for (const y of [-52, -18])
    piece(
      pen,
      [
        [33, y - 3],
        [55, y - 3],
        [55, y + 2],
        [33, y + 2],
      ],
      stuff,
      0.1,
    );
  cuts(pen, stuff.cut, [[40, -22, 24, 0.7, -Math.PI / 2]]);
}

/** A beam engine of the age of steam: still, or working, with every part driven from the one before it. */
export const steamEngine: DrawThing = (pen, look) => {
  const stuff = stuffOf(look);
  const working = look.is('working');
  if (look.thread) pen.glow(0, -110, 190, YELLOW_RGB, 0.32);
  // The crank goes round, and from where its pin is every other part follows. At rest it stands up and to the right.
  const turn = -0.62 + look.time * 2.1 * working;
  const crank = polar(WHEEL, turn, CRANK);
  const angle = leverAngle(PIVOT, HALF, crank, ROD);
  const next = leverAngle(PIVOT, HALF, polar(WHEEL, turn + 0.05, CRANK), ROD);
  frame(pen, stuff);
  pump(pen, angle, stuff);
  flywheel(pen, WHEEL, 47, turn, 6, stuff);
  governor(pen, turn, working, stuff);
  drawBeam(pen, angle, stuff);
  // The piston rod is rigid: the piston is always the same way below the crosshead.
  const head = parallelMotion(pen, angle, CYLINDER, stuff);
  const piston = head + PISTON_ROD;
  line(
    pen,
    [
      [CYLINDER, head],
      [CYLINDER, -112],
    ],
    INK,
    6,
  );
  line(
    pen,
    [
      [CYLINDER - 1.4, head + 3],
      [CYLINDER - 1.4, -114],
    ],
    PAPER,
    0.9,
  );
  // The left end of the beam rises when the right end falls.
  cylinder(pen, piston, next > angle, look, stuff);
  // The connecting rod and the crank, in front of the wheel.
  const end = polar(PIVOT, angle, HALF);
  bar(pen, end, crank, 5.4, stuff);
  bar(pen, WHEEL, crank, 8, stuff);
  pin(pen, end, 4.4, stuff);
  dot(pen, ...crank, 1.4, stuff.cut);
  faded(pen, working, () => {
    smoke(
      pen,
      { x: CYLINDER - 45, y: -48, puffs: 5, size: 5, rise: 26, wind: -5, seed: 3, speed: 0.7 },
      look.time,
      WARM[0],
      0.95,
    );
    smoke(
      pen,
      { x: CYLINDER + 9, y: -122, puffs: 4, size: 3, rise: 30, wind: 10, seed: 8, speed: 0.55 },
      look.time,
      WARM[0],
      0.9,
    );
  });
  sweeps(pen, stuff.cut, [[[-16, -12], [0, -14], [16, -12], 0.6]]);
};
