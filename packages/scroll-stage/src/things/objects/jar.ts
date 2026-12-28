import { blob, box, cuts, dot, line, shape, type Spot } from '../../pen/marks.js';
import { chance, ramp } from '../../pen/numbers.js';
import type { Pen } from '../../pen/pen.js';
import { CREAM, INK, PAPER, RUST, WARM, YELLOW } from '../../pen/tones.js';
import { sweeps } from '../carve.js';
import { cord, faded, stuffOf, threadGlow, turned, type Stuff } from '../kit.js';
import type { DrawThing, Look } from '../look.js';
import { glassBody, glints, within } from './glass.js';

const JAR: readonly Spot[] = [
  [-16, -60],
  [16, -60],
  [17, -55],
  [23, -50],
  [25, -42],
  [25, -8],
  [21, -1.6],
  [0, -0.4],
  [-21, -1.6],
  [-25, -8],
  [-25, -42],
  [-23, -50],
  [-17, -55],
];

/** A heart in its liquid: it beats twice and rests, the way hearts do. */
function drawHeart(pen: Pen, look: Look): void {
  const moment = (look.time * 1.1) % 1;
  const beat = 1 + 0.12 * Math.max(0, Math.sin(moment * Math.PI * 6)) * (moment < 0.34 ? 1 : 0);
  const flesh = look.thread ? YELLOW : RUST;
  turned(pen, 0, -24, -0.12, () => {
    pen.scale(beat);
    // The great vessels that rise out of it.
    for (const spots of [
      [
        [-3, -8],
        [-5, -15],
        [-10, -16],
      ],
      [
        [2, -8],
        [3, -16],
        [9, -18],
      ],
      [
        [0, -8],
        [-0.6, -18],
      ],
    ] as const) {
      cord(pen, spots, INK, 5.4);
      cord(pen, spots, flesh, 3);
    }
    const heart: readonly Spot[] = [
      [-4, -10],
      [-12, -7],
      [-13, 1],
      [-7, 9],
      [3, 15],
      [8, 8],
      [12, 0],
      [11, -8],
      [3, -11],
      [0, -8],
    ];
    blob(pen, heart, flesh);
    cord(pen, heart, INK, 1.4, true);
    sweeps(pen, INK, [
      [[-1, -8], [-3, 1], [2, 11], 0.8],
      [[-2, -1], [-7, 1], [-9, 5], 0.6],
      [[0, 3], [5, 3], [8, -1], 0.5],
    ]);
    sweeps(pen, PAPER, [[[-10, -5], [-10.6, 1], [-6, 6], 1.1]]);
  });
}

/** Dried beans, poured in so that they lie every way. */
function drawBeans(pen: Pen, stuff: Stuff): void {
  for (let row = 0; row < 7; row += 1)
    for (let column = 0; column < 7; column += 1) {
      const index = row * 7 + column;
      const x = -23 + column * 7.6 + (row % 2) * 3.4 + (chance(index) - 0.5) * 3;
      const y = -4 - row * 5.6 + (chance(index + 5) - 0.5) * 2.4;
      turned(pen, x, y, (chance(index + 9) - 0.5) * 2.4, () => {
        pen.beginPath();
        pen.ellipse(0, 0, 4.6, 3.2, 0, 0, Math.PI * 2);
        pen.fill(stuff.thread ? stuff.body : INK);
        if (stuff.thread) pen.stroke(INK, 0.8);
        cuts(pen, stuff.thread ? INK : WARM[0], [[-2.6, -0.6, 4.4, 0.55, 0.14]]);
      });
    }
}

/** Plain liquid to the shoulder, its surface gently moving. */
function drawLiquid(pen: Pen, top: number, colour: string, time: number): void {
  const tip = Math.sin(time * 1.7) * 1.1;
  shape(
    pen,
    [
      [-28, top + tip],
      [28, top - tip],
      [28, 4],
      [-28, 4],
    ],
    colour,
    0,
  );
  line(
    pen,
    [
      [-24, top + tip * 0.86 + 0.4],
      [24, top - tip * 0.86 + 0.4],
    ],
    PAPER,
    1.3,
  );
}

function drawContents(pen: Pen, look: Look, stuff: Stuff, full: number): void {
  if (full <= 0.01) return;
  if (look.look === 'beans') {
    // The beans run out from the top down as the jar empties.
    within(pen, JAR, () => {
      pen.translate(0, (1 - full) * 44);
      drawBeans(pen, stuff);
    });
    return;
  }
  const heart = look.look === 'heart';
  const level = -2 - (heart ? 48 : 42) * full;
  within(pen, JAR, () => drawLiquid(pen, level, heart ? CREAM : stuff.thread ? stuff.body : WARM[2], look.time));
  if (!heart) return;
  faded(pen, full * 2, () => drawHeart(pen, look));
  for (let bubble = 0; bubble < 5; bubble += 1) {
    const age = (look.time * 0.12 + bubble / 5) % 1;
    dot(pen, -17 + chance(bubble) * 6 + bubble * 7, -5 - age * 36 * full, 1.1, PAPER);
    pen.beginPath();
    pen.arc(-17 + chance(bubble) * 6 + bubble * 7, -5 - age * 36 * full, 1.4, 0, Math.PI * 2);
    pen.stroke(INK, 0.5);
  }
}

/** The screw lid: on while there is something in it, lying beside it when there is not. */
function drawLid(pen: Pen, full: number, stuff: Stuff): void {
  const off = 1 - full;
  // It is lifted off and set down, leaning, in front of the jar.
  turned(pen, off * 8, -64 + off * 59 - Math.sin(off * Math.PI) * 16, off * -0.16, () => {
    box(pen, -18, -4.4, 36, 8, stuff.thread ? stuff.body : INK, 0.3);
    if (stuff.thread)
      line(
        pen,
        [
          [-18, -4.4],
          [18, -4.4],
          [18, 3.6],
          [-18, 3.6],
          [-18, -4.4],
        ],
        INK,
        0.9,
      );
    cuts(
      pen,
      stuff.thread ? INK : WARM[0],
      Array.from({ length: 9 }, (_, rib) => [-14.6 + rib * 3.7, -2.6, 4.6, 0.5, Math.PI / 2] as const),
    );
    line(
      pen,
      [
        [-17, -3.6],
        [17, -3.8],
      ],
      stuff.thread ? PAPER : WARM[0],
      0.8,
    );
  });
}

/** A screw-top glass jar with what its look says in it: liquid, a beating heart, or beans. */
export const jar: DrawThing = (pen, look) => {
  const stuff = stuffOf(look);
  const full = ramp(0, 1, look.is('full'));
  threadGlow(pen, stuff, 0, -30, 52);
  glassBody(pen, JAR);
  drawContents(pen, look, stuff, full);
  cord(pen, JAR, INK, 1.8, true);
  box(pen, -17.4, -61, 34.8, 4, INK, 0.2);
  line(
    pen,
    [
      [-15, -59],
      [15, -59],
    ],
    WARM[0],
    0.8,
  );
  glints(pen, -19.6, -44, -10);
  sweeps(pen, PAPER, [[[20.6, -30], [21.4, -16], [18, -6], 0.8]]);
  drawLid(pen, full, stuff);
};
