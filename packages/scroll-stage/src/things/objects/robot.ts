import { cuts, dot, line, ring, shape, smoke, type Spot } from '../../pen/marks.js';
import { ramp } from '../../pen/numbers.js';
import type { Pen } from '../../pen/pen.js';
import { INK, PAPER, WARM, YELLOW_LIGHT } from '../../pen/tones.js';
import { cord, faded, piece, round, stuffOf, threadGlow, turned, type Stuff } from '../kit.js';
import type { DrawThing, Look } from '../look.js';

/** A round joint with its pin. */
function joint(pen: Pen, [x, y]: Spot, radius: number, stuff: Stuff): void {
  dot(pen, x, y, radius + 0.8, INK);
  dot(pen, x, y, radius, stuff.thread ? stuff.mid : INK);
  ring(pen, x, y, radius * 0.55, 0.6, stuff.cut);
}

/** A jointed limb of two tubes: from the root, by the angle of each part (0 hangs straight down). */
function limb(
  pen: Pen,
  root: Spot,
  first: number,
  second: number,
  long: readonly [number, number],
  stuff: Stuff,
): Spot {
  const middle: Spot = [root[0] + Math.sin(first) * long[0], root[1] + Math.cos(first) * long[0]];
  const end: Spot = [middle[0] + Math.sin(second) * long[1], middle[1] + Math.cos(second) * long[1]];
  for (const [from, to, width] of [
    [root, middle, 5.4],
    [middle, end, 4.6],
  ] as const) {
    line(pen, [from, to], INK, width + 1.6);
    line(pen, [from, to], stuff.thread ? stuff.body : INK, width);
    line(
      pen,
      [
        [from[0] - 1.2, from[1]],
        [to[0] - 1.2, to[1]],
      ],
      stuff.thread ? PAPER : stuff.cut,
      0.6,
    );
  }
  joint(pen, middle, 3.2, stuff);
  return end;
}

/** A leg with its flat foot. */
function leg(pen: Pen, hip: Spot, swing: number, knee: number, stuff: Stuff): void {
  const [x, y] = limb(pen, hip, swing, swing - knee, [20, 19], stuff);
  piece(
    pen,
    [
      [x - 5, y - 1],
      [x + 6, y - 1],
      [x + 9, y + 4],
      [x - 6, y + 4],
    ],
    stuff,
    0.15,
  );
}

/** An arm ending in a two-fingered grip. */
function arm(pen: Pen, shoulder: Spot, upper: number, fore: number, stuff: Stuff): void {
  const [x, y] = limb(pen, shoulder, upper, fore, [15, 15], stuff);
  for (const side of [-0.6, 0.6]) {
    const tip: Spot = [x + Math.sin(fore + side * 0.5) * 7, y + Math.cos(fore + side * 0.5) * 7];
    cord(pen, [[x, y], [x + Math.sin(fore + side) * 5, y + Math.cos(fore + side) * 5], tip], INK, 2.4);
  }
  joint(pen, [x, y], 2.6, stuff);
  joint(pen, shoulder, 4, stuff);
}

/** The head: a rounded case with two round eyes and a slot to speak through. */
function head(pen: Pen, stuff: Stuff, look: Look, lit: number): void {
  const { cut } = stuff;
  piece(
    pen,
    [
      [-3, 0],
      [3, 0],
      [3, 5],
      [-3, 5],
    ],
    stuff,
    0.1,
  );
  round(
    pen,
    [
      [-13, -3],
      [-13.6, -13],
      [-9, -19],
      [2, -20],
      [11, -18],
      [14, -11],
      [13, -2],
      [0, -1],
    ],
    stuff,
  );
  line(
    pen,
    [
      [-1, -20],
      [-3, -26],
    ],
    INK,
    1.3,
  );
  dot(pen, -3, -26.6, 2, INK);
  for (const x of [0.4, 9]) {
    dot(pen, x, -11.4, 3.6, INK);
    ring(pen, x, -11.4, 3, 0.8, stuff.thread ? PAPER : cut);
    faded(pen, lit, () => {
      pen.glow(x, -11.4, 8, look.thread ? [255, 240, 160] : [235, 216, 172], 0.8);
      dot(pen, x, -11.4, 2.1, look.thread ? YELLOW_LIGHT : PAPER);
    });
  }
  line(
    pen,
    [
      [1, -5],
      [10, -5],
    ],
    stuff.thread ? INK : cut,
    1.4,
    [1.6, 1],
  );
  cuts(pen, stuff.thread ? PAPER : cut, [[-11, -14.6, 9, 0.8, -0.9]]);
}

/** A walking machine: standing, at work, or broken down with its head hanging. */
export const robot: DrawThing = (pen, look) => {
  const stuff = stuffOf(look);
  const { cut } = stuff;
  const working = look.is('working');
  const broken = ramp(0, 1, look.is('broken'));
  threadGlow(pen, stuff, 0, -52, 62);
  const stride = look.moving ? Math.sin(look.travelled / 9) : 0;
  const hammering = Math.sin(look.time * 6) * working;
  // Broken, it sags at the knees and leans.
  const sink = broken * 9;
  const lean = broken * 0.2;
  const hip = -40 + sink - Math.abs(stride) * 1.4;
  leg(pen, [-6, hip], stride * 0.42 - broken * 0.2, Math.max(0, stride) * 0.6 - broken * 0.9, stuff);
  turned(pen, 0, hip, lean, () => {
    // Far arm, body, near arm.
    arm(
      pen,
      [-9, -29],
      -0.2 - stride * 0.4 - working * 0.5 + broken * 0.1,
      -0.05 - stride * 0.4 + working * 1.2 - hammering * 0.3,
      stuff,
    );
    piece(
      pen,
      [
        [-9, -2],
        [9, -2],
        [10, 4],
        [-10, 4],
      ],
      stuff,
      0.15,
    );
    piece(
      pen,
      [
        [-15, -36],
        [15, -36],
        [13, -6],
        [8, -2],
        [-8, -2],
        [-13, -6],
      ],
      stuff,
      0.15,
    );
    piece(
      pen,
      [
        [-9, -30],
        [9, -30],
        [9, -15],
        [-9, -15],
      ],
      { ...stuff, body: stuff.thread ? stuff.mid : INK },
      0.1,
    );
    line(
      pen,
      [
        [-9, -30],
        [9, -30],
        [9, -15],
        [-9, -15],
        [-9, -30],
      ],
      cut,
      0.8,
    );
    // A dial whose needle moves while it works.
    ring(pen, -3, -22.5, 4, 0.7, cut);
    line(
      pen,
      [
        [-3, -22.5],
        [-3 + Math.sin(hammering * 1.4 - broken * 2) * 3.4, -22.5 - Math.cos(hammering * 1.4 - broken * 2) * 3.4],
      ],
      cut,
      0.9,
    );
    // One of three lamps is lit, and while it works the light steps from one to the next.
    const step = working > 0.5 ? Math.floor(look.time * 3) % 3 : 0;
    for (const [index, y] of [-26, -22, -18].entries())
      dot(pen, 5, y, 1.3, index === step && broken < 0.5 ? PAPER : WARM[1]);
    for (const x of [-11, 11]) for (const y of [-33, -9]) dot(pen, x, y, 0.9, cut);
    turned(pen, 0, -41, broken * 0.66 + Math.sin(look.time * 0.7) * 0.03 * (1 - broken), () => {
      pen.translate(broken * 2, broken * 2);
      head(pen, stuff, look, (1 - broken) * (0.55 + 0.45 * working));
    });
    arm(
      pen,
      [10, -29],
      0.16 + stride * 0.4 + working * 0.85 - broken * 0.1,
      0.1 + stride * 0.4 + working * 1.75 + hammering * 0.55,
      stuff,
    );
  });
  leg(pen, [6, hip], -stride * 0.42 + broken * 0.5, Math.max(0, -stride) * 0.6 + broken * 0.9, stuff);
  // Sparks from its work.
  faded(pen, working * (hammering > 0.1 || look.time === 0 ? 1 : 0.2), () => {
    pen.glow(27, -52, 12, [235, 216, 172], 0.7);
    for (const [dx, dy] of [
      [6, -6],
      [8, 0],
      [5, 7],
      [1, -9],
    ] as const)
      line(
        pen,
        [
          [27 + dx * 0.4, -52 + dy * 0.4],
          [27 + dx, -52 + dy],
        ],
        INK,
        1.1,
      );
  });
  // Broken: a spring out of its side, a part on the floor, and smoke.
  faded(pen, broken, () => {
    cord(
      pen,
      [
        [14, -44],
        [20, -48],
        [17, -42],
        [23, -44],
        [21, -37],
        [27, -39],
      ],
      INK,
      1.1,
    );
    ring(pen, -22, -3.4, 3.2, 1.8, INK);
    shape(
      pen,
      [
        [18, 0],
        [20, -4],
        [25, -3],
        [26, 0],
      ],
      INK,
      0.3,
    );
    smoke(
      pen,
      { x: -6, y: -72, puffs: 5, size: 3.2, rise: 22, wind: -6, seed: 11, speed: 0.3 },
      look.time,
      WARM[1],
      0.85,
    );
  });
};
