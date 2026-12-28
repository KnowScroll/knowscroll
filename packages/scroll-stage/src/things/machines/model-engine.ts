import { cuts, dot, line, smoke, type Spot } from '../../pen/marks.js';
import { ramp } from '../../pen/numbers.js';
import type { Pen } from '../../pen/pen.js';
import { CREAM, INK, PAPER, WARM, YELLOW, YELLOW_RGB } from '../../pen/tones.js';
import { sweeps } from '../carve.js';
import { cord, faded, piece, round, stuffOf, threadGlow, turned, type Stuff } from '../kit.js';
import type { DrawThing, Look } from '../look.js';
import { bar, flywheel, pin, polar, sliderAt } from './linkage.js';

const WHEEL: Spot = [26, -36];
const CRANK = 6;
const ROD = 19;

/** The wooden stand, the little upright boiler with its chimney and the spirit lamp that heats it. */
function boiler(pen: Pen, look: Look, stuff: Stuff, broken: number): void {
  const { cut } = stuff;
  piece(
    pen,
    [
      [-43, -8],
      [43, -8],
      [45, 0],
      [-45, 0],
    ],
    stuff,
    0.3,
  );
  cuts(pen, cut, [
    [-36, -5, 30, 0.5],
    [6, -3.4, 30, 0.45],
  ]);
  for (const x of [-37, -13])
    line(
      pen,
      [
        [x, -8],
        [x, -20],
      ],
      INK,
      3,
    );
  // The lamp and its flame, out once the engine is broken.
  piece(
    pen,
    [
      [-31, -13],
      [-19, -13],
      [-21, -8],
      [-29, -8],
    ],
    stuff,
    0.1,
  );
  faded(pen, 1 - broken, () => {
    const high = 6 + Math.sin(look.time * 11) * 0.9;
    pen.glow(-25, -16, 14, look.thread ? YELLOW_RGB : [235, 216, 172], 0.8);
    cord(
      pen,
      [
        [-27.6, -13.6],
        [-25, -13 - high],
        [-22.4, -13.6],
      ],
      look.thread ? YELLOW : CREAM,
      2.6,
    );
  });
  round(
    pen,
    [
      [-38, -20],
      [-39, -50],
      [-36, -62],
      [-25, -67],
      [-14, -62],
      [-11, -50],
      [-12, -20],
      [-25, -18],
    ],
    stuff,
  );
  for (const y of [-25, -52])
    cord(
      pen,
      [
        [-38, y],
        [-25, y + 2],
        [-12, y],
      ],
      cut,
      1,
    );
  for (let rivet = 0; rivet < 5; rivet += 1)
    dot(pen, -35 + rivet * 5, -49 + Math.sin((rivet / 4) * Math.PI) * 1.4, 0.8, cut);
  sweeps(pen, stuff.thread ? PAPER : cut, [[[-34.6, -58], [-35.6, -40], [-34.4, -28], 1.6]]);
  piece(
    pen,
    [
      [-29, -84],
      [-21, -84],
      [-22, -66],
      [-28, -66],
    ],
    stuff,
    0.1,
  );
  piece(
    pen,
    [
      [-31, -88],
      [-19, -88],
      [-20, -84],
      [-30, -84],
    ],
    stuff,
    0.1,
  );
  // The glass on the front that shows the water.
  line(
    pen,
    [
      [-18, -46],
      [-18, -30],
    ],
    stuff.thread ? INK : PAPER,
    3,
  );
  line(
    pen,
    [
      [-18, -40],
      [-18, -30],
    ],
    WARM[2],
    1.6,
  );
}

/** The cylinder lying level and the pipe that brings it steam from the top of the boiler. */
function cylinder(pen: Pen, stuff: Stuff): void {
  cord(
    pen,
    [
      [-22, -66],
      [-12, -70],
      [-6, -58],
      [-6, -42],
    ],
    INK,
    3.6,
  );
  cord(
    pen,
    [
      [-21, -67],
      [-13, -69.6],
      [-7, -58],
    ],
    stuff.cut,
    0.7,
  );
  for (const x of [-10, -1])
    piece(
      pen,
      [
        [x, -30],
        [x + 3, -30],
        [x + 5, -8],
        [x - 2, -8],
      ],
      stuff,
      0.1,
    );
  piece(
    pen,
    [
      [-13, -42],
      [1, -42],
      [1, -30],
      [-13, -30],
    ],
    stuff,
    0.1,
  );
  for (const x of [-14, -0.6])
    piece(
      pen,
      [
        [x, -44],
        [x + 3, -44],
        [x + 3, -28],
        [x, -28],
      ],
      stuff,
      0.1,
    );
}

/** A toy that is a real engine: a boiler, one cylinder, a rod, a crank and a wheel. */
export const modelEngine: DrawThing = (pen, look) => {
  const stuff = stuffOf(look);
  const working = look.is('working');
  const broken = ramp(0, 1, look.is('broken'));
  threadGlow(pen, stuff, 0, -42, 60);
  boiler(pen, look, stuff, broken);
  cylinder(pen, stuff);
  const turn = -0.7 + look.time * 7 * working;
  // Its bearing stands on the base, with the small pulley for whatever it is to drive.
  piece(
    pen,
    [
      [23, -36],
      [29, -36],
      [35, -8],
      [30, -8],
      [26, -26],
      [22, -8],
      [17, -8],
    ],
    stuff,
    0.15,
  );
  const pinAt = polar(WHEEL, turn, CRANK);
  const head = sliderAt(pinAt, WHEEL[1], ROD);
  // Broken, the wheel has jumped its bearing and lies against the stand.
  turned(pen, WHEEL[0] + broken * 8, WHEEL[1] + broken * 17, broken * 0.5, () => {
    pen.scale(1, 1 - broken * 0.16);
    flywheel(pen, [0, 0], 18, turn, 5, stuff);
  });
  line(
    pen,
    [
      [1, -36],
      [head * (1 - broken) + 9 * broken, -36],
    ],
    INK,
    2.6,
  );
  if (broken < 0.5) {
    bar(pen, [head, -36], pinAt, 2.6, stuff);
    bar(pen, WHEEL, pinAt, 3.4, stuff);
  } else {
    // The rod hangs bent from the piston and the crank is bare.
    cord(
      pen,
      [
        [9, -36],
        [16, -30],
        [14, -19],
        [20, -11],
      ],
      INK,
      3,
    );
    pin(pen, [9, -36], 2, stuff);
    pin(pen, WHEEL, 3, stuff);
  }
  faded(pen, working, () => {
    smoke(
      pen,
      { x: -25, y: -92, puffs: 4, size: 2.6, rise: 20, wind: 7, seed: 5, speed: 0.6 },
      look.time,
      WARM[0],
      0.95,
    );
    smoke(
      pen,
      { x: -4, y: -45, puffs: 3, size: 1.6, rise: 16, wind: 6, seed: 12, speed: 0.9 },
      look.time,
      WARM[0],
      0.9,
    );
  });
  faded(pen, broken, () => {
    // A split seam in the boiler with the steam rushing out, and a screw on the table.
    line(
      pen,
      [
        [-13, -52],
        [-19, -46],
        [-15, -42],
        [-21, -35],
      ],
      PAPER,
      2.2,
    );
    line(
      pen,
      [
        [-13, -52],
        [-19, -46],
        [-15, -42],
        [-21, -35],
      ],
      INK,
      0.8,
    );
    smoke(pen, { x: -8, y: -48, puffs: 6, size: 4, rise: 34, wind: 14, seed: 2, speed: 0.8 }, look.time, WARM[1], 0.95);
    dot(pen, 4, -10, 2.2, INK);
    line(
      pen,
      [
        [4, -10],
        [10, -9.4],
      ],
      INK,
      1.8,
    );
  });
};
