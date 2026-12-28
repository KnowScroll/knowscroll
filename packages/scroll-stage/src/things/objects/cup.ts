import { blob, cuts, curve, type Spot } from '../../pen/marks.js';
import { ramp } from '../../pen/numbers.js';
import type { Pen } from '../../pen/pen.js';
import { INK, PAPER, WARM } from '../../pen/tones.js';
import { sweeps } from '../carve.js';
import { cord, faded, round, stuffOf, threadGlow, turned, type Stuff } from '../kit.js';
import type { DrawThing } from '../look.js';

const RIM = -30;

function drawSaucer(pen: Pen, stuff: Stuff): void {
  round(
    pen,
    [
      [-21, -6],
      [-12, -8],
      [12, -8],
      [21, -6],
      [13, -1.6],
      [8, 0],
      [-8, 0],
      [-13, -1.6],
    ],
    stuff,
  );
  cord(
    pen,
    [
      [-17, -5.6],
      [-6, -6.8],
      [8, -6.8],
      [17, -5.6],
    ],
    stuff.cut,
    0.8,
  );
  cuts(pen, stuff.cut, [[-8, -1.6, 16, 0.4]]);
}

/** The cup itself, its mouth seen from a little above, so that one can see whether anything is in it. */
function drawBowl(pen: Pen, stuff: Stuff, full: number): void {
  const { cut, body } = stuff;
  cord(
    pen,
    [
      [14, -26],
      [21.4, -27],
      [22.6, -20],
      [17, -15],
      [12, -14],
    ],
    stuff.thread ? INK : body,
    stuff.thread ? 5.2 : 3.8,
  );
  if (stuff.thread)
    cord(
      pen,
      [
        [14, -26],
        [21.4, -27],
        [22.6, -20],
        [17, -15],
        [12, -14],
      ],
      body,
      3.4,
    );
  round(
    pen,
    [
      [-17, RIM],
      [0, RIM + 1],
      [17, RIM],
      [15.4, -20],
      [10, -11],
      [6, -8],
      [-6, -8],
      [-10, -11],
      [-15.4, -20],
    ],
    stuff,
  );
  sweeps(pen, cut, [
    [[-13.6, -26], [-12, -17], [-6, -10.6], 1.3],
    [[13, -23], [11, -16], [8, -13], 0.7],
  ]);
  // A band round it with small flowers of four cuts.
  cord(
    pen,
    [
      [-15.6, -22.6],
      [0, -20.6],
      [15.6, -22.6],
    ],
    cut,
    0.7,
  );
  for (const x of [-8, 0, 8])
    cuts(pen, cut, [
      [x - 2, -17.4, 4, 0.55],
      [x, -19.4, 4, 0.55, Math.PI / 2],
    ]);
  pen.beginPath();
  pen.ellipse(0, RIM, 17, 3.6, 0, 0, Math.PI * 2);
  pen.fill(PAPER);
  pen.stroke(INK, 1.3);
  if (full <= 0.01) {
    // Empty, the far wall shows inside with a ring where the tea stood.
    cord(
      pen,
      [
        [-12, RIM + 0.6],
        [0, RIM + 2],
        [12, RIM + 0.6],
      ],
      WARM[1],
      0.8,
    );
    return;
  }
  pen.beginPath();
  pen.ellipse(0, RIM + 0.5 + (1 - full) * 2, 14.6 * (0.6 + 0.4 * full), 2.6 * full, 0, 0, Math.PI * 2);
  pen.fill(INK);
  cord(
    pen,
    [
      [-9, RIM],
      [-4, RIM + 1.2],
      [3, RIM + 1.1],
    ],
    PAPER,
    0.7,
  );
}

/** Steam in two slow ribbons. */
function drawSteam(pen: Pen, time: number, colour: string): void {
  for (const [x, start] of [
    [-5, 0],
    [5, 2.4],
  ] as const) {
    const spots: Spot[] = Array.from({ length: 6 }, (_, step) => [
      x + Math.sin(step * 1.25 - time * 1.8 + start) * (1 + step * 0.55),
      RIM - 4 - step * 2.7,
    ]);
    curve(pen, spots, false);
    pen.stroke(colour, 1.5);
  }
}

/** The pool that runs from the mouth of a cup on its side, out over the table toward us. */
function drawPuddle(pen: Pen, share: number, stuff: Stuff): void {
  faded(pen, share * 2, () => {
    const reach = share * 14;
    blob(
      pen,
      [
        [-6, -10],
        [-6 - reach * 0.4, -12],
        [-9 - reach, -8],
        [-8 - reach * 0.7, -2],
        [-4 - reach * 0.2, -4],
        [4, -1],
        [6, -6],
      ],
      stuff.thread ? stuff.mid : INK,
    );
    cord(
      pen,
      [
        [-8 - reach * 0.6, -8],
        [-8, -8.6],
      ],
      PAPER,
      1,
    );
    cord(
      pen,
      [
        [-6, -4.6],
        [0, -3.6],
      ],
      PAPER,
      0.7,
    );
    for (const [x, y] of [
      [-12 - reach, -14],
      [-5 - reach, -17],
    ] as const) {
      pen.beginPath();
      pen.arc(x, y, 1.5 * share, 0, Math.PI * 2);
      pen.fill(stuff.thread ? stuff.mid : INK);
    }
  });
}

/** A teacup on its saucer: steaming, drained, or knocked over with its tea across the table. */
export const cup: DrawThing = (pen, look) => {
  const stuff = stuffOf(look);
  const spilled = ramp(0, 1, look.is('spilled'));
  const full = look.is('full');
  threadGlow(pen, stuff, 0, -20, 36);
  turned(pen, spilled * 5, 0, 0, () => drawSaucer(pen, stuff));
  // It tips over toward the left and comes to lie on its side.
  turned(pen, spilled * 7, spilled * -13, -spilled * 1.42, () => {
    pen.translate(0, spilled * 19);
    drawBowl(pen, stuff, full);
  });
  drawPuddle(pen, spilled, stuff);
  faded(pen, full, () => drawSteam(pen, look.time, WARM[2]));
};
