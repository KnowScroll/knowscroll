import { blob, cuts, dot, line, ring, type Spot } from '../../pen/marks.js';
import { TAU } from '../../pen/numbers.js';
import type { Pen } from '../../pen/pen.js';
import { INK, PAPER, WARM, WATER } from '../../pen/tones.js';
import { sweeps } from '../carve.js';
import { cord, faded, piece, round, stuffOf, type Stuff } from '../kit.js';
import type { DrawThing, Look } from '../look.js';
import { bar, pin, polar } from './linkage.js';

/** The pin the handle rocks on, held out from the head of the pump. */
const ROCK: Spot = [-9, -92];

/** The iron barrel on its stone, with its collars, spout and cap. */
function column(pen: Pen, stuff: Stuff): void {
  const { cut } = stuff;
  piece(
    pen,
    [
      [-30, -6],
      [28, -6],
      [31, 0],
      [-33, 0],
    ],
    stuff,
    0.4,
  );
  piece(
    pen,
    [
      [-12, -12],
      [8, -12],
      [11, -6],
      [-15, -6],
    ],
    stuff,
    0.2,
  );
  piece(
    pen,
    [
      [-9, -12],
      [-7, -84],
      [5, -84],
      [7, -12],
    ],
    stuff,
    0.2,
  );
  for (const y of [-18, -46, -80])
    piece(
      pen,
      [
        [-11, y - 4],
        [9, y - 4],
        [9, y],
        [-11, y],
      ],
      stuff,
      0.15,
    );
  // The spout with its lip.
  cord(
    pen,
    [
      [5, -66],
      [18, -67],
      [23, -62],
      [23, -56],
    ],
    INK,
    7.4,
  );
  cord(
    pen,
    [
      [5, -68.4],
      [17, -69.4],
      [22, -65],
    ],
    cut,
    0.9,
  );
  line(
    pen,
    [
      [19, -55],
      [27, -55],
    ],
    INK,
    3,
  );
  round(
    pen,
    [
      [-10, -84],
      [-8, -94],
      [-1, -99],
      [6, -94],
      [8, -84],
    ],
    stuff,
  );
  dot(pen, -1, -101.6, 2.8, INK);
  sweeps(pen, stuff.thread ? PAPER : cut, [[[-4.6, -76], [-5.4, -50], [-6, -22], 1.6]]);
  cuts(pen, cut, [
    [-27, -3, 20, 0.45],
    [10, -3.4, 16, 0.45],
  ]);
}

/** The bucket under the spout, with as much water in it as has been pumped. */
function bucket(pen: Pen, level: number, stuff: Stuff): void {
  piece(
    pen,
    [
      [13, -26],
      [34, -26],
      [31, -6],
      [16, -6],
    ],
    stuff,
    0.2,
  );
  for (const y of [-22, -11])
    line(
      pen,
      [
        [14, y],
        [33, y],
      ],
      stuff.cut,
      0.8,
    );
  pen.beginPath();
  pen.ellipse(23.5, -26, 10.5, 3, 0, 0, TAU);
  pen.fill(level > 0.5 ? WATER : WARM[3]);
  pen.stroke(INK, 1.2);
  faded(pen, level, () =>
    line(
      pen,
      [
        [17, -26.4],
        [24, -25.4],
      ],
      PAPER,
      0.9,
    ),
  );
}

/** The gush on the down stroke of the handle. */
function gush(pen: Pen, strength: number, look: Look): void {
  faded(pen, strength, () => {
    const fall: readonly Spot[] = [
      [23, -54],
      [23.6, -42],
      [23.8, -27],
    ];
    cord(pen, fall, INK, 2 + strength * 4.4);
    cord(pen, fall, WATER, 0.8 + strength * 3.4);
    for (let drop = 0; drop < 6; drop += 1) {
      const age = (look.time * 2.4 + drop / 6) % 1;
      const side = drop % 2 === 0 ? -1 : 1;
      const x = 23.6 + side * (3 + age * 12);
      const y = -27 - Math.sin(age * Math.PI) * 9;
      dot(pen, x, y, 1.6, INK);
      dot(pen, x, y, 1, WATER);
    }
  });
}

/** A village pump: the handle goes down, the rod comes up and the water gushes from the spout. */
export const pump: DrawThing = (pen, look) => {
  const stuff = stuffOf(look);
  const working = look.is('working');
  const beat = Math.sin(look.time * 3.4 + 0.9) * working;
  // The handle's angle, to the left and downward; `beat` rocks it.
  const angle = Math.PI - 0.5 - beat * 0.45;
  column(pen, stuff);
  bucket(pen, working, stuff);
  // The plunger rod goes up out of the head as the handle's long end goes down.
  const short = polar(ROCK, angle + Math.PI, 10);
  bar(pen, short, [-1.4, short[1] + 14], 2.4, stuff);
  line(pen, [[-9, -86], ROCK], INK, 5);
  const bend = polar(ROCK, angle, 22);
  const grip = polar(bend, angle - 0.34, 20);
  if (stuff.thread) cord(pen, [ROCK, bend, grip], INK, 7);
  cord(pen, [short, ROCK, bend, grip], stuff.thread ? stuff.body : INK, 4.6);
  cord(pen, [ROCK, bend, grip], stuff.thread ? PAPER : stuff.cut, 0.7);
  dot(pen, grip[0], grip[1], 4.6, INK);
  ring(pen, grip[0], grip[1], 2.4, 0.8, stuff.cut);
  pin(pen, ROCK, 3.6, stuff);
  // Water surges on the stroke that lifts the plunger, and between strokes it still runs thinly.
  gush(pen, (0.3 + 0.7 * Math.max(0, Math.cos(look.time * 3.4 + 0.2))) * working, look);
  blob(
    pen,
    [
      [14, -0.6],
      [20, -2.4],
      [28, -1.4],
      [34, -0.4],
      [24, 0.6],
    ],
    working > 0.5 ? WATER : INK,
  );
};
