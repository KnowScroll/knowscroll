import { blob, box, cuts, dot, line, shape } from '../pen/marks.js';
import { clamp } from '../pen/numbers.js';
import type { Pen } from '../pen/pen.js';
import { type Tones, WARM } from '../pen/tones.js';
import { lightOf } from './building/lamps.js';
import type { DrawThing, Look } from './look.js';

/** Where each tent of a camp is pitched, back rows first: x, y and size. */
const CAMPS: readonly (readonly (readonly [x: number, y: number, size: number])[])[] = [
  [[0, 0, 1]],
  [
    [18, -9, 0.6],
    [-12, 0, 0.72],
  ],
  [
    [2, -18, 0.5],
    [-21, 0, 0.58],
    [23, 0, 0.58],
  ],
  [
    [-19, -17, 0.46],
    [21, -17, 0.46],
    [-22, 0, 0.55],
    [22, 0, 0.55],
  ],
  [
    [-20, -19, 0.43],
    [20, -19, 0.43],
    [-27, 0, 0.43],
    [0, -3, 0.43],
    [27, 0, 0.43],
  ],
  [
    [-26, -20, 0.4],
    [1, -23, 0.4],
    [27, -20, 0.4],
    [-27, 0, 0.43],
    [1, -3, 0.43],
    [28, 0, 0.43],
  ],
  [
    [-24, -24, 0.37],
    [3, -28, 0.37],
    [28, -23, 0.37],
    [-13, -11, 0.4],
    [17, -10, 0.4],
    [-27, 1, 0.42],
    [28, 2, 0.42],
  ],
  [
    [-22, -28, 0.34],
    [6, -30, 0.34],
    [30, -26, 0.34],
    [-30, -13, 0.38],
    [-1, -14, 0.38],
    [24, -11, 0.38],
    [-17, 1, 0.42],
    [14, 2, 0.42],
  ],
];

/** The long side and the front of a ridge tent, with its poles and ropes. */
function frame(pen: Pen, tones: Tones): void {
  const { ink } = tones;
  for (const [from, to] of [
    [
      [-24, -46],
      [-41, 0],
    ],
    [
      [17, -50],
      [41, 0],
    ],
  ] as const)
    line(pen, [from, to], ink, 1);
  box(pen, -42, -3, 2.4, 5, ink, 0);
  box(pen, 39.6, -3, 2.4, 5, ink, 0);
  box(pen, 16, -57, 2, 10, ink, 0);
  box(pen, -25, -52, 2, 9, ink, 0);
  shape(
    pen,
    [
      [-37, 1],
      [-24, -46],
      [17, -52],
      [36, 1],
      [33, 2],
    ],
    ink,
    0.4,
    6,
  );
}

/** The shadow of somebody sitting up with a book, thrown on the wall of the tent. */
function reader(pen: Pen, lit: number, ink: string): void {
  pen.save();
  pen.fade(lit * 0.85);
  dot(pen, -13, -23, 4, ink);
  blob(
    pen,
    [
      [-21, -2],
      [-19, -14],
      [-14, -19],
      [-9, -15],
      [-8, -9],
      [-1, -8],
      [-2, -2],
    ],
    ink,
  );
  box(pen, -5, -14, 4, 6, ink, 0.2);
  pen.restore();
}

/** The canvas itself, dull by day and glowing when somebody has a lamp inside. */
function canvas(pen: Pen, look: Look): void {
  const { ink } = look.tones;
  const lit = look.is('lit');
  const { glass, shine } = lightOf(look);
  const panels = (side: string, front: string): void => {
    shape(
      pen,
      [
        [-34, -1],
        [-23, -43.4],
        [15, -49],
        [-2, -1],
      ],
      side,
      0.3,
      2,
    );
    shape(
      pen,
      [
        [1.5, -1],
        [17, -48],
        [33, -1],
      ],
      front,
      0.3,
      3,
    );
  };
  panels(WARM[2], WARM[1]);
  if (lit > 0) {
    pen.save();
    pen.fade(lit);
    panels(glass, shine);
    pen.restore();
    reader(pen, lit, ink);
  }
  // The door flaps are tied back.
  shape(
    pen,
    [
      [9, -1],
      [17, -38],
      [26, -1],
    ],
    ink,
    0.2,
  );
  cuts(pen, ink, [
    [-22, -41, 40, 0.8, 2.0],
    [-8, -44, 42, 0.7, 1.95],
    [4, -46, 40, 0.6, 1.93],
    [-30, -12, 24, 0.6, -0.12],
    [17, -47, 40, 0.8, 1.2],
  ]);
  cuts(pen, look.tones.cut, [
    [11, -2, 32, 0.8, -1.36],
    [23, -2, 26, 0.6, -1.83],
    [-23, -45, 39, 0.7, -0.14],
  ]);
}

export const tent: DrawThing = (pen, look) => {
  const whole = Math.round(clamp(Math.ceil(look.count), 1, CAMPS.length));
  const camp = CAMPS[whole - 1] ?? [];
  const lit = look.is('lit');
  camp.forEach(([x, y, size], index) => {
    // The newest tent of a growing camp is still being raised.
    const raised = index === camp.length - 1 ? clamp(look.count - (whole - 1), 0.15, 1) : 1;
    pen.save();
    pen.translate(x, y);
    pen.scale(size, size * raised);
    if (lit > 0) pen.glow(-4, -22, 52, lightOf(look).rgb, (look.thread ? 0.46 : 0.24) * lit);
    pen.sprite(`tent ${look.tones.ink}`, { left: -44, top: -60, width: 88, height: 64 }, look.detail * size, (sheet) =>
      frame(sheet, look.tones),
    );
    canvas(pen, look);
    pen.restore();
  });
};
