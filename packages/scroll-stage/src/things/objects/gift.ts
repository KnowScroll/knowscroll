import { cuts, dot, line, shape, type Spot } from '../../pen/marks.js';
import { ramp } from '../../pen/numbers.js';
import type { Pen } from '../../pen/pen.js';
import { INK, PAPER, WARM } from '../../pen/tones.js';
import { cord, faded, piece, stuffOf, threadGlow, turned, type Stuff } from '../kit.js';
import type { DrawThing } from '../look.js';

/** The bow on top: two loops, the knot and the loose ends. */
function bow(pen: Pen, ribbon: string): void {
  for (const side of [-1, 1]) {
    const loop: readonly Spot[] = [
      [0, 0],
      [side * 7, -9],
      [side * 15, -8],
      [side * 14, -2],
      [side * 6, 0],
      [0, 0],
    ];
    cord(pen, loop, INK, 5.4);
    cord(pen, loop, ribbon, 3);
    cord(
      pen,
      [
        [0, 0],
        [side * 5, 3],
        [side * 12, 4],
      ],
      INK,
      4.6,
    );
    cord(
      pen,
      [
        [0, 0],
        [side * 5, 3],
        [side * 12, 4],
      ],
      ribbon,
      2.4,
    );
  }
  dot(pen, 0, -0.6, 3.6, INK);
  dot(pen, 0, -0.6, 2.2, ribbon);
}

/** The lid with its band of ribbon and the bow. */
function lid(pen: Pen, stuff: Stuff, ribbon: string): void {
  piece(
    pen,
    [
      [-26, -9],
      [26, -9],
      [26, 2],
      [-26, 2],
    ],
    stuff,
    0.25,
  );
  line(
    pen,
    [
      [-25, -7.6],
      [25, -7.6],
    ],
    stuff.cut,
    0.8,
  );
  shape(
    pen,
    [
      [-4, -9.6],
      [4, -9.6],
      [4, 2.4],
      [-4, 2.4],
    ],
    ribbon,
    0.15,
  );
  pen.save();
  pen.translate(0, -10);
  bow(pen, ribbon);
  pen.restore();
}

/** A wrapped box tied with ribbon; open, the lid leans beside it and light comes out. */
export const gift: DrawThing = (pen, look) => {
  const stuff = stuffOf(look);
  const open = ramp(0, 1, look.is('open'));
  const ribbon = stuff.thread ? PAPER : look.tones.cut;
  threadGlow(pen, stuff, 0, -20, 40);
  // The lid comes up and off, and is set down behind the box, leaning on it.
  const put = (): void =>
    turned(pen, -open * 13, -32 + open * 2 - Math.sin(open * Math.PI) * 20, -open * 0.72, () =>
      lid(pen, stuff, ribbon),
    );
  if (open >= 0.6) put();
  faded(pen, open, () => {
    pen.glow(0, -34, 34, [255, 240, 190], 0.85);
    for (const [dx, dy] of [
      [-18, -12],
      [-9, -19],
      [0, -21],
      [9, -19],
      [18, -12],
    ] as const)
      line(
        pen,
        [
          [dx * 0.5, -32 + dy * 0.35],
          [dx, -32 + dy],
        ],
        INK,
        1.5,
      );
  });
  piece(
    pen,
    [
      [-23, -30],
      [23, -30],
      [22, 0],
      [-22, 0],
    ],
    stuff,
    0.25,
  );
  shape(
    pen,
    [
      [-4, -30],
      [4, -30],
      [4, 0],
      [-4, 0],
    ],
    ribbon,
    0.15,
  );
  // Small stars printed on the paper.
  for (const [x, y] of [
    [-15, -21],
    [-12, -8],
    [13, -16],
    [16, -5],
    [-18, -3],
    [10, -26],
  ] as const)
    cuts(pen, stuff.thread ? INK : stuff.cut, [
      [x - 2, y, 4, 0.6],
      [x, y - 2, 4, 0.6, Math.PI / 2],
    ]);
  faded(pen, open, () => {
    shape(
      pen,
      [
        [-23, -30],
        [23, -30],
        [20, -33.4],
        [-20, -33.4],
      ],
      WARM[2],
      0,
    );
    // Tissue standing out of the box.
    shape(
      pen,
      [
        [-17, -31],
        [-12, -40],
        [-6, -33],
        [0, -43],
        [7, -33],
        [13, -39],
        [18, -31],
      ],
      PAPER,
      0.3,
    );
    line(
      pen,
      [
        [-17, -31],
        [-12, -40],
        [-6, -33],
        [0, -43],
        [7, -33],
        [13, -39],
        [18, -31],
      ],
      INK,
      1,
    );
  });
  if (open < 0.6) put();
};
