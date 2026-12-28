import { cuts, dot, line, shape, type Spot } from '../../pen/marks.js';
import { ramp } from '../../pen/numbers.js';
import type { Pen } from '../../pen/pen.js';
import { INK, PAPER, type Tones } from '../../pen/tones.js';
import { sweeps } from '../carve.js';
import { cord, faded } from '../kit.js';
import type { DrawThing } from '../look.js';

/** The arrow along the line y = -20: goose-feather flights, a pale shaft edged in ink and an iron broadhead. */
function drawArrow(pen: Pen, { ink, cut }: Tones): void {
  line(
    pen,
    [
      [-48, -20],
      [46, -20],
    ],
    INK,
    3.4,
  );
  line(
    pen,
    [
      [-47, -20],
      [46, -20],
    ],
    PAPER,
    1.2,
  );
  for (const side of [-1, 1]) {
    const flight: readonly Spot[] = [
      [-46, -20 + side],
      [-52, -20 + side * 9],
      [-38, -20 + side * 8],
      [-27, -20 + side],
    ];
    shape(pen, flight, ink, 0.25);
    for (const x of [-45, -40, -35])
      line(
        pen,
        [
          [x - 2, -20 + side * 7],
          [x + 3, -20 + side * 1.6],
        ],
        cut,
        0.7,
      );
  }
  // The nock and the binding.
  shape(
    pen,
    [
      [-52, -23],
      [-47, -21.4],
      [-47, -18.6],
      [-52, -17],
      [-49.6, -20],
    ],
    ink,
    0,
  );
  for (const x of [-25, -23, 40, 42])
    line(
      pen,
      [
        [x, -22],
        [x, -18],
      ],
      INK,
      1,
    );
  shape(
    pen,
    [
      [58, -20],
      [42, -27],
      [46, -20],
      [42, -13],
    ],
    ink,
    0.15,
  );
  cuts(pen, cut, [[46, -21, 9, 0.7, 0.1]]);
}

/** A bow drawn to the full: the stave bent hard, its grip bound, the string pulled back to the nock. */
function drawBow(pen: Pen, { ink, cut }: Tones): void {
  line(
    pen,
    [
      [-17, -40],
      [-49, -20],
      [-17, 0],
    ],
    ink,
    1.1,
  );
  const limbs: readonly Spot[] = [
    [-21, -41],
    [-15, -39.4],
    [-3, -32],
    [4, -20],
    [-3, -8],
    [-15, -0.6],
    [-21, 1],
  ];
  cord(pen, limbs, ink, 4.6);
  cord(
    pen,
    [
      [-12, -36],
      [-3, -29.6],
      [1.6, -23],
    ],
    cut,
    0.8,
  );
  for (const y of [-25, -22, -19, -16])
    line(
      pen,
      [
        [0.4, y],
        [6, y + 0.6],
      ],
      INK,
      2.2,
    );
  line(
    pen,
    [
      [3.6, -25.6],
      [3.6, -15],
    ],
    cut,
    0.7,
  );
  for (const y of [-40.4, 0.4]) dot(pen, -18.6, y, 1.8, ink);
}

/** An arrow on a drawn bow, or loosed and flying. */
export const arrow: DrawThing = (pen, look) => {
  const { tones } = look;
  const flying = ramp(0, 1, look.is('flying'));
  faded(pen, 1 - flying, () => drawBow(pen, tones));
  pen.save();
  // Loosed, it leaps forward and then holds the middle of its place, shivering as it goes.
  const shiver = Math.sin(look.time * 34) * 0.6 * flying;
  pen.translate(Math.sin(flying * Math.PI) * 6 - flying * 1, shiver);
  drawArrow(pen, tones);
  pen.restore();
  faded(pen, flying, () => {
    for (const [y, start, long] of [
      [-31, -28, 22],
      [-9, -34, 18],
      [-27, 4, 16],
      [-13, -4, 24],
    ] as const) {
      const run = (look.time * 2.2 + start * 0.07) % 1;
      const x = start - run * 16;
      sweeps(pen, INK, [[[x - long, y], [x - long / 2, y], [x, y], 0.9 * (1 - run * 0.5)]]);
    }
  });
};
