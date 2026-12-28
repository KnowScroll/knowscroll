import { blob, cuts, dot, line, shape, type Spot } from '../../pen/marks.js';
import { ramp } from '../../pen/numbers.js';
import type { Pen } from '../../pen/pen.js';
import { INK, PAPER, type Tones, WARM } from '../../pen/tones.js';
import { sweeps } from '../carve.js';
import { cord, faded } from '../kit.js';
import type { DrawThing } from '../look.js';

/** The woven body: stakes going up, and the weavers passing in front of one and behind the next. */
function weave(pen: Pen, { ink, cut }: Tones): void {
  shape(
    pen,
    [
      [-31, -26],
      [31, -26],
      [24, -2],
      [20, 0],
      [-20, 0],
      [-24, -2],
    ],
    ink,
    0.4,
  );
  for (let row = 0; row < 4; row += 1) {
    const y = -22 + row * 5.8;
    const half = 29 - row * 1.8;
    for (let turn = 0; turn * 7 < half * 2 - 3; turn += 1) {
      const x = -half + turn * 7 + (row % 2) * 3.5;
      cord(
        pen,
        [
          [x, y + 1],
          [x + 2.6, y - 1.6],
          [x + 5.2, y + 1],
        ],
        cut,
        1.3,
      );
    }
  }
  for (let stake = -3; stake <= 3; stake += 1)
    line(
      pen,
      [
        [stake * 8.4, -25],
        [stake * 6.6, -1],
      ],
      cut,
      0.6,
    );
}

/** The rim, plaited. */
function rim(pen: Pen, { ink, cut }: Tones): void {
  cord(
    pen,
    [
      [-33, -27],
      [0, -24],
      [33, -27],
    ],
    ink,
    6.4,
  );
  for (let turn = -30; turn < 30; turn += 5.4) {
    const y = -27 + 3 * (1 - (turn / 33) ** 2);
    line(
      pen,
      [
        [turn, y - 2],
        [turn + 3.4, y + 2],
      ],
      cut,
      1,
    );
  }
}

/** What has been gathered: apples and a loaf under a cloth that hangs over one side. */
function goods(pen: Pen): void {
  blob(
    pen,
    [
      [-4, -28],
      [-2, -40],
      [10, -44],
      [22, -40],
      [25, -29],
    ],
    INK,
  );
  cuts(pen, PAPER, [
    [3, -37, 8, 0.9, -1],
    [9.6, -39, 8, 0.9, -1],
    [16, -37, 7, 0.8, -1],
  ]);
  for (const [x, y, radius] of [
    [-21, -31, 8],
    [-9, -32, 8.6],
    [-15, -40, 7.4],
  ] as const) {
    dot(pen, x, y, radius + 1, INK);
    dot(pen, x, y, radius, WARM[1]);
    line(
      pen,
      [
        [x, y - radius],
        [x + 2.4, y - radius - 4],
      ],
      INK,
      1.3,
    );
    sweeps(pen, PAPER, [[[x - radius * 0.65, y], [x - radius * 0.5, y - radius * 0.55], [x, y - radius * 0.7], 1]]);
  }
  const cloth: readonly Spot[] = [
    [4, -30],
    [20, -33],
    [32, -28],
    [34, -12],
    [26, -17],
    [22, -9],
    [16, -24],
  ];
  shape(pen, cloth, PAPER, 0.3);
  line(pen, [...cloth, cloth[0]!], INK, 1);
  line(
    pen,
    [
      [19, -28],
      [24, -15],
    ],
    WARM[1],
    1.8,
  );
  line(
    pen,
    [
      [26, -29],
      [31, -17],
    ],
    WARM[1],
    1.8,
  );
}

/** A wicker basket with a high handle, full of what was bought or empty. */
export const basket: DrawThing = (pen, look) => {
  const { tones } = look;
  const full = ramp(0, 1, look.is('full'));
  // The handle goes over the back.
  cord(
    pen,
    [
      [-26, -25],
      [-19, -45],
      [0, -51],
      [19, -45],
      [26, -25],
    ],
    tones.ink,
    4.4,
  );
  cord(
    pen,
    [
      [-24, -30],
      [-17, -44],
      [0, -49],
      [13, -46],
    ],
    tones.cut,
    0.7,
  );
  // Empty one sees the far side of its inside.
  blob(
    pen,
    [
      [-30, -27],
      [0, -32],
      [30, -27],
      [0, -23],
    ],
    WARM[3],
  );
  cord(
    pen,
    [
      [-30, -27],
      [-14, -31],
      [0, -32],
      [14, -31],
      [30, -27],
    ],
    tones.ink,
    2.6,
  );
  faded(pen, full, () => {
    pen.save();
    pen.translate(0, (1 - full) * -10);
    goods(pen);
    pen.restore();
  });
  weave(pen, tones);
  rim(pen, tones);
  faded(pen, full, () => {
    const hang: readonly Spot[] = [
      [16, -25],
      [33, -27],
      [34, -12],
      [26, -17],
      [22, -9],
    ];
    shape(pen, hang, PAPER, 0.3);
    line(pen, [...hang, hang[0]!], INK, 1);
    line(
      pen,
      [
        [22, -24],
        [24.6, -15],
      ],
      WARM[1],
      1.8,
    );
    line(
      pen,
      [
        [28, -25],
        [31, -16],
      ],
      WARM[1],
      1.8,
    );
  });
};
