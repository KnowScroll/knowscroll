import { cuts, dot, line, ring, shape } from '../../pen/marks.js';
import { ramp } from '../../pen/numbers.js';
import type { Pen } from '../../pen/pen.js';
import { INK, PAPER, WARM } from '../../pen/tones.js';
import { sweeps } from '../carve.js';
import { cord, piece, stuffOf, threadGlow, turned, type Stuff } from '../kit.js';
import type { DrawThing } from '../look.js';

/** The hilt, its guard at 0,0 and its grip running to the right: a bound grip, a knuckle bow and a pommel. */
function drawHilt(pen: Pen, stuff: Stuff): void {
  const { cut } = stuff;
  piece(
    pen,
    [
      [1, -3],
      [16, -2.6],
      [16, 2.6],
      [1, 3],
    ],
    stuff,
    0.1,
  );
  for (let wrap = 0; wrap < 5; wrap += 1)
    line(
      pen,
      [
        [3 + wrap * 2.6, 2.6],
        [5 + wrap * 2.6, -2.6],
      ],
      cut,
      0.8,
    );
  dot(pen, 18.6, 0, 3.6, stuff.thread ? INK : stuff.body);
  dot(pen, 18.6, 0, 2.3, stuff.body);
  dot(pen, 18, -0.8, 0.8, PAPER);
  cord(
    pen,
    [
      [0.6, 5.4],
      [5, 7.4],
      [13, 6.2],
      [18, 2],
    ],
    stuff.thread ? INK : stuff.body,
    2.4,
  );
  if (stuff.thread)
    cord(
      pen,
      [
        [0.6, 5.4],
        [5, 7.4],
        [13, 6.2],
        [18, 2],
      ],
      stuff.body,
      1.2,
    );
  piece(
    pen,
    [
      [-2.4, -8],
      [1.6, -7],
      [1.4, 6],
      [-1.4, 7.4],
      [-2.8, 1],
    ],
    stuff,
    0.1,
  );
  dot(pen, -0.6, -8, 1.8, stuff.thread ? INK : stuff.body);
}

/** The blade, from the guard at 0 to its point: steel with a fuller down it. */
function drawBlade(pen: Pen, time: number): void {
  shape(
    pen,
    [
      [0, -2.8],
      [-52, -2.4],
      [-66, 0.8],
      [-52, 2.6],
      [0, 2.8],
    ],
    PAPER,
    0,
  );
  line(
    pen,
    [
      [0, -2.8],
      [-52, -2.4],
      [-66, 0.8],
      [-52, 2.6],
      [0, 2.8],
    ],
    INK,
    1.2,
  );
  line(
    pen,
    [
      [-3, -0.2],
      [-48, 0],
    ],
    WARM[1],
    1.1,
  );
  // A glint runs along the edge now and then; at rest it sits near the point.
  const along = (time * 0.35 + 0.76) % 1;
  sweeps(pen, PAPER, [[[-4 - along * 52, -5], [-7 - along * 52, -4.6], [-10 - along * 52, -5], 0.7]]);
  cuts(pen, INK, [[-9 - along * 52, -6.4, 4, 0.4, -Math.PI / 2]]);
}

/** The scabbard, its mouth at 0,0 and its chape at the far left. */
function drawScabbard(pen: Pen, stuff: Stuff): void {
  const { cut } = stuff;
  piece(
    pen,
    [
      [0, -4],
      [-58, -3.6],
      [-66, -1.4],
      [-68, 1],
      [-66, 3.4],
      [-56, 4],
      [0, 4.2],
    ],
    stuff,
    0.2,
  );
  for (const x of [-4, -26]) {
    piece(
      pen,
      [
        [x - 4, -4.8],
        [x + 1, -4.8],
        [x + 1, 5],
        [x - 4, 5],
      ],
      stuff,
      0.1,
    );
    ring(pen, x - 1.5, -5.8, 1.6, 0.9, stuff.thread ? INK : stuff.body);
    line(
      pen,
      [
        [x - 2.6, -3],
        [x - 2.6, 3.4],
      ],
      cut,
      0.7,
    );
  }
  piece(
    pen,
    [
      [-58, -4.2],
      [-66, -2],
      [-69, 1],
      [-66, 4],
      [-57, 4.6],
    ],
    stuff,
    0.1,
  );
  cuts(pen, cut, [
    [-52, -1.6, 20, 0.5],
    [-22, -1.8, 14, 0.5],
    [-48, 2, 30, 0.35],
  ]);
}

/** A sword lying down: in its scabbard, or drawn out of it and laid above. */
export const sword: DrawThing = (pen, look) => {
  const stuff = stuffOf(look);
  const drawn = ramp(0, 1, look.is('drawn'));
  const out = ramp(0, 0.6, drawn);
  const up = ramp(0.5, 1, drawn);
  threadGlow(pen, stuff, 0, -9, 52);
  turned(pen, 22 - out * 2, -5.4, 0, () => drawScabbard(pen, stuff));
  // The blade slides out of the mouth, and only then lifts clear and lies across.
  const x = 24 + out * 12 - up * 10;
  turned(pen, x, -5.4 - up * 9.6, up * -0.03, () => {
    // While it is still coming out, only what has left the mouth is seen.
    if (out > 0) {
      const shown = up > 0 ? 70 : x - (22 - out * 2);
      pen.save();
      pen.beginPath();
      pen.rect(-shown, -12, shown, 24);
      pen.clip();
      drawBlade(pen, look.time);
      pen.restore();
    }
    drawHilt(pen, stuff);
  });
};
