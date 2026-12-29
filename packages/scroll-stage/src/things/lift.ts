import { box, cuts, dot, line, ring, shape, type Spot } from '../pen/marks.js';
import { mix, TAU } from '../pen/numbers.js';
import type { Pen } from '../pen/pen.js';
import { CREAM, INK, PAPER, WARM } from '../pen/tones.js';
import { faded, piece, stuffOf, threadGlow, type Stuff } from './kit.js';
import type { DrawThing, Look } from './look.js';

/** The car of the lift, 46 wide and 62 high: room for a grown person. */
const HIGH = 62;
/** Where its floor is at each end of the shaft, and where it is caught in a fall. */
const BOTTOM = -3;
const TOP = -92;
const FALLING = -42;
const WHEEL = -164;

/** The shaft: two guide rails with cross bracing, a beam at the top and the pit at the bottom. */
function shaft(pen: Pen, look: Look): void {
  const { ink, cut, mid } = look.tones;
  pen.sprite(`lift shaft ${ink}`, { left: -36, top: -172, width: 72, height: 174 }, look.detail, (sheet) => {
    box(sheet, -28, -158, 56, 158, WARM[0], 0);
    for (let y = 0; y > -150; y -= 26) {
      for (const [from, to] of [
        [-28, 28],
        [28, -28],
      ] as const)
        line(
          sheet,
          [
            [from, y],
            [to, y - 26],
          ],
          WARM[1],
          0.8,
        );
      line(
        sheet,
        [
          [-28, y - 26],
          [28, y - 26],
        ],
        WARM[1],
        1.2,
      );
    }
    for (const x of [-32, 27]) {
      box(sheet, x, -168, 5, 169, ink, 0.2);
      for (let y = -160; y < -4; y += 10) dot(sheet, x + 2.5, y, 0.8, cut);
    }
    box(sheet, -35, -172, 70, 7, ink, 0.2);
    cuts(sheet, mid, [[-30, -169, 58, 0.7]]);
    box(sheet, -35, -2, 70, 3, ink, 0.2);
  });
}

/** The wheel at the top, which turns as the car goes. */
function sheave(pen: Pen, turn: number, { tones }: Look): void {
  const { ink, cut } = tones;
  dot(pen, 0, WHEEL, 9.6, ink);
  ring(pen, 0, WHEEL, 7.4, 0.8, cut);
  for (let spoke = 0; spoke < 5; spoke += 1) {
    const angle = turn + (spoke / 5) * TAU;
    line(
      pen,
      [
        [0, WHEEL],
        [Math.cos(angle) * 7, WHEEL + Math.sin(angle) * 7],
      ],
      cut,
      0.9,
    );
  }
  dot(pen, 0, WHEEL, 2, cut);
}

/** The cable, whole down to the car, or parted, with its two ends whipping. */
function cable(pen: Pen, floor: number, broken: number, { time, tones }: Look): void {
  const roof = floor - HIGH - 8;
  if (broken < 0.25) {
    line(
      pen,
      [
        [0, WHEEL + 9],
        [0, roof],
      ],
      tones.ink,
      1.5,
    );
    return;
  }
  const whip = Math.sin(time * 9) * 3;
  // The end from the wheel curls one way and the end on the car the other, so that the gap between them is plain.
  for (const [from, run, side] of [
    [WHEEL + 9, 17, 1],
    [roof, -10, -1],
  ] as const) {
    const end: Spot = [(9 - whip) * side, from + run];
    pen.beginPath();
    pen.moveTo(0, from);
    pen.bezierCurveTo(side, from + run * 0.5, (10 + whip) * side, from + run * 0.4, ...end);
    pen.stroke(tones.ink, 1.5);
    for (const lean of [-2.4, 0, 2.6])
      line(pen, [end, [end[0] + lean + side, end[1] + Math.sign(run) * 3.6]], tones.ink, 0.6);
  }
}

/** An iron cage with a folding gate of crossed bars, open enough to see that it is empty. */
function cage(pen: Pen, stuff: Stuff): void {
  const { cut } = stuff;
  box(pen, -20, -HIGH + 6, 40, HIGH - 10, CREAM, 0);
  for (let x = -20; x < 20; x += 10) {
    const rise: readonly Spot[] = [
      [x, -4],
      [x + 10, -28],
      [x, -52],
    ];
    line(pen, rise, INK, 1.1);
    line(
      pen,
      rise.map(([at, y]) => [2 * x + 10 - at, y] as const),
      INK,
      1.1,
    );
  }
  for (let x = -20; x <= 20; x += 10)
    line(
      pen,
      [
        [x, -HIGH + 6],
        [x, -3],
      ],
      INK,
      1.5,
    );
  for (const x of [-23, 18]) {
    piece(
      pen,
      [
        [x, -HIGH],
        [x + 5, -HIGH],
        [x + 5, 0],
        [x, 0],
      ],
      stuff,
      0.2,
    );
  }
  piece(
    pen,
    [
      [-25, -5],
      [25, -5],
      [25, 1],
      [-25, 1],
    ],
    stuff,
    0.2,
  );
  piece(
    pen,
    [
      [-25, -HIGH],
      [-18, -HIGH - 8],
      [18, -HIGH - 8],
      [25, -HIGH],
      [25, -HIGH + 7],
      [-25, -HIGH + 7],
    ],
    stuff,
    0.2,
  );
  cuts(pen, cut, [
    [-21, -HIGH + 2, 42, 0.8],
    [-21, -2, 42, 0.6],
    [-14, -HIGH - 5, 28, 0.6],
  ]);
}

/** A cabin of today: smooth walls, two sliding doors and an arrow over them that tells which way it goes. */
function cabin(pen: Pen, stuff: Stuff, going: number): void {
  const { cut } = stuff;
  piece(
    pen,
    [
      [-25, -HIGH - 7],
      [25, -HIGH - 7],
      [25, 1],
      [-25, 1],
    ],
    stuff,
    0.15,
  );
  box(pen, -18, -HIGH + 5, 36, HIGH - 9, PAPER, 0.1);
  for (const [from, to] of [
    [-16.6, -1],
    [1, 16.6],
  ] as const) {
    box(pen, from, -HIGH + 7, to - from, HIGH - 12, WARM[1], 0.1);
    cuts(pen, PAPER, [[from + 3, -HIGH + 14, 30, 0.7, Math.PI / 2]]);
  }
  line(
    pen,
    [
      [0, -HIGH + 5],
      [0, -4],
    ],
    INK,
    1.4,
  );
  box(pen, -8, -HIGH - 4.6, 16, 7.4, INK, 0);
  // The arrow points down unless the car is high or on its way up.
  const up = going > 0.5 ? -1 : 1;
  shape(
    pen,
    [
      [-4, -HIGH - 1 - up * 2],
      [4, -HIGH - 1 - up * 2],
      [0, -HIGH - 1 + up * 2.6],
    ],
    CREAM,
    0,
  );
  cuts(pen, cut, [[-22, -HIGH - 2, 11, 0.6]]);
  cuts(pen, cut, [[11, -HIGH - 2, 11, 0.6]]);
}

/** The strokes of air above a falling car. */
function rush(pen: Pen, floor: number, falling: number, { time, tones }: Look): void {
  faded(pen, falling, () => {
    [-19, -11, 13, 21].forEach((x, index) => {
      const age = (((time * 1.6 + index * 0.31) % 1) + 1) % 1;
      const top = floor - HIGH - 22 - age * 14 - (index % 2) * 6;
      line(
        pen,
        [
          [x, top],
          [x, top - 17],
        ],
        tones.ink,
        1.3,
      );
    });
  });
}

/** A lift in its shaft: at the bottom, at the top, or falling with its cable parted. */
export const lift: DrawThing = (pen, look) => {
  const up = look.is('up');
  const falling = look.is('falling');
  const down = 1 - up - falling;
  const floor = down * BOTTOM + up * TOP + falling * FALLING;
  const stuff = stuffOf(look);
  shaft(pen, look);
  sheave(pen, floor * 0.12, look);
  cable(pen, floor, falling, look);
  rush(pen, floor, falling, look);
  threadGlow(pen, stuff, 0, floor - HIGH / 2, 56);
  pen.save();
  pen.translate(Math.sin(look.time * 31) * 0.7 * falling, mix(floor, floor + 1, falling));
  pen.translate(0, -HIGH / 2);
  pen.rotate(falling * 0.11);
  pen.translate(0, HIGH / 2);
  if (look.look === 'cabin') cabin(pen, stuff, up);
  else cage(pen, stuff);
  pen.restore();
};
