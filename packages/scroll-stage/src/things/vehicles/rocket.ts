import { blob, box, dot, line, ring, shape, smoke } from '../../pen/marks.js';
import type { Pen } from '../../pen/pen.js';
import { CREAM, EMBER_RGB, PAPER, WARM, YELLOW, YELLOW_RGB } from '../../pen/tones.js';
import type { DrawThing, Look } from '../look.js';

/** The frame it waits in, with its arms reaching to the hull. */
function gantry(pen: Pen, { tones }: Look): void {
  const { ink } = tones;
  for (const x of [-29, -20])
    line(
      pen,
      [
        [x, 0],
        [x, -144],
      ],
      ink,
      1.8,
    );
  for (let level = 0; level < 9; level += 1) {
    const y = -level * 16;
    line(
      pen,
      [
        [-29, y],
        [-20, y - 16],
      ],
      ink,
      0.9,
    );
    line(
      pen,
      [
        [-29, y - 16],
        [-20, y - 16],
      ],
      ink,
      1.1,
    );
  }
  for (const y of [-112, -56])
    line(
      pen,
      [
        [-20, y],
        [-12, y],
      ],
      ink,
      2,
    );
  box(pen, -30, -4, 60, 4, ink);
}

/** One tongue of the blast, as long as `long` and as wide as `wide`, pointing down from under the nozzle. */
function blast(pen: Pen, wide: number, long: number, colour: string, edge: string, time: number): void {
  const lick = (side: number): number => Math.sin(time * 23 + side * 2 + long) * wide * 0.16;
  pen.beginPath();
  pen.moveTo(-wide / 2, -8);
  pen.quadraticCurveTo(-wide, -8 + long * 0.4, -wide * 0.34 + lick(1), -8 + long * 0.66);
  pen.lineTo(-wide * 0.3, -8 + long * 0.52);
  pen.lineTo(lick(2), -8 + long);
  pen.lineTo(wide * 0.3, -8 + long * 0.58);
  pen.lineTo(wide * 0.36 + lick(3), -8 + long * 0.74);
  pen.quadraticCurveTo(wide, -8 + long * 0.4, wide / 2, -8);
  pen.closePath();
  pen.stroke(edge, 1.6);
  pen.fill(colour);
}

/** The fire under it and the clouds it rolls out. */
function exhaust(pen: Pen, amount: number, { time, thread, tones }: Look): void {
  if (amount < 0.02) return;
  pen.save();
  pen.fade(amount);
  smoke(pen, { x: -6, y: 18, puffs: 6, size: 9, rise: 16, wind: -46, seed: 2, speed: 0.5 }, time, WARM[0]);
  smoke(pen, { x: 6, y: 18, puffs: 6, size: 9, rise: 16, wind: 46, seed: 9, speed: 0.5 }, time, WARM[0]);
  pen.glow(0, 6, 44, thread ? YELLOW_RGB : EMBER_RGB, 0.9);
  blast(pen, 22, 48, thread ? YELLOW : CREAM, tones.ink, time);
  blast(pen, 11, 30, PAPER, thread ? YELLOW : WARM[0], time * 1.3);
  pen.restore();
}

/** The hull: nose, two stages banded apart, portholes and swept fins. */
function hull(pen: Pen, { tones, thread }: Look): void {
  const { ink, paper, mid, cut } = tones;
  for (const side of [-1, 1]) {
    shape(
      pen,
      [
        [side * 11, -52],
        [side * 24, -24],
        [side * 24, -6],
        [side * 17, -6],
        [side * 10, -20],
      ],
      ink,
      0.2,
    );
  }
  shape(
    pen,
    [
      [-8, -16],
      [8, -16],
      [10, -6],
      [-10, -6],
    ],
    ink,
    0.2,
  );
  blob(
    pen,
    [
      [-11, -16],
      [-12, -40],
      [-12, -100],
      [-11, -134],
      [-7, -150],
      [0, -166],
      [7, -150],
      [11, -134],
      [12, -100],
      [12, -40],
      [11, -16],
    ],
    paper,
  );
  pen.stroke(ink, 2);
  blob(
    pen,
    [
      [-9.6, -140],
      [-6, -152],
      [0, -165],
      [6, -152],
      [9.6, -140],
    ],
    thread ? YELLOW : ink,
  );
  // Shade down one side makes it round.
  shape(
    pen,
    [
      [4, -138],
      [10.6, -130],
      [11, -18],
      [4, -18],
    ],
    mid,
    0,
  );
  for (const [y, deep] of [
    [-128, 5],
    [-74, 9],
    [-30, 4],
  ] as const) {
    box(pen, -12, y, 24, deep, ink);
  }
  line(
    pen,
    [
      [-9, -124],
      [-9, -76],
    ],
    cut,
    0.7,
  );
  for (const y of [-112, -96]) {
    dot(pen, -1, y, 4.4, ink);
    ring(pen, -1, y, 4.4, 1.2, cut);
    dot(pen, -2.4, y - 1.4, 1.1, paper);
  }
  shape(
    pen,
    [
      [-1.6, -46],
      [1.6, -46],
      [1.6, -10],
      [-1.6, -10],
    ],
    ink,
    0,
  );
}

/** A rocket: waiting in its gantry, or climbing on its own fire. */
export const rocket: DrawThing = (pen, look) => {
  const flying = look.is('flying');
  if (flying < 0.98) {
    pen.save();
    pen.fade(1 - flying);
    gantry(pen, look);
    pen.restore();
  }
  pen.save();
  pen.translate(Math.sin(look.time * 27) * 0.6 * flying, -22 * flying);
  exhaust(pen, flying, look);
  hull(pen, look);
  pen.restore();
};
