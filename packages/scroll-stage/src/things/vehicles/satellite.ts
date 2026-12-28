import { blob, box, curve, dot, line, ring, shape } from '../../pen/marks.js';
import type { Pen } from '../../pen/pen.js';
import { CREAM, EMBER_RGB, WARM, YELLOW, YELLOW_RGB } from '../../pen/tones.js';
import type { DrawThing, Look } from '../look.js';

/** A wing of solar cells on its arm. */
function panel(pen: Pen, side: -1 | 1, { tones }: Look): void {
  const { ink, cut } = tones;
  line(
    pen,
    [
      [side * 12, -30],
      [side * 22, -30],
    ],
    ink,
    2.6,
  );
  const left = side > 0 ? 21 : -64;
  box(pen, left, -42, 43, 24, ink);
  for (let column = 1; column < 6; column += 1)
    line(
      pen,
      [
        [left + column * 7.2, -41],
        [left + column * 7.2, -19],
      ],
      cut,
      0.7,
    );
  for (let row = 1; row < 3; row += 1)
    line(
      pen,
      [
        [left + 1, -42 + row * 8],
        [left + 42, -42 + row * 8],
      ],
      cut,
      0.7,
    );
  // The sun catches one corner of the cells.
  line(
    pen,
    [
      [left + 3, -36],
      [left + 10, -41],
    ],
    CREAM,
    1.6,
  );
}

/** The body wrapped in crumpled foil, its dish turned to the ground and whips above. */
function body(pen: Pen, look: Look): void {
  const { ink, paper, cut } = look.tones;
  const blink = Math.sin(look.time * 4 + look.seed) > 0.4;
  line(
    pen,
    [
      [-6, -44],
      [-13, -57],
    ],
    ink,
    1.2,
  );
  line(
    pen,
    [
      [6, -44],
      [10, -59],
    ],
    ink,
    1.2,
  );
  dot(pen, -13, -57, 1.6, ink);
  shape(
    pen,
    [
      [-13, -43],
      [13, -43],
      [13, -17],
      [-13, -17],
    ],
    look.thread ? YELLOW : paper,
    0.6,
    3,
  );
  line(
    pen,
    [
      [-13, -43],
      [13, -43],
      [13, -17],
      [-13, -17],
      [-13, -43],
    ],
    ink,
    2,
  );
  for (const crease of [
    [
      [-12, -38],
      [-6, -34],
      [-9, -27],
      [-3, -18],
    ],
    [
      [-4, -42],
      [1, -35],
      [8, -37],
      [12, -30],
    ],
    [
      [2, -18],
      [5, -26],
      [12, -23],
    ],
  ] as const) {
    line(pen, crease, ink, 0.6);
  }
  box(pen, -6, -36, 10, 9, ink);
  ring(pen, -1, -31.5, 2.6, 0.9, cut);
  // The dish on its stalk.
  line(
    pen,
    [
      [0, -17],
      [2, -11],
    ],
    ink,
    2,
  );
  blob(
    pen,
    [
      [-10, -11],
      [2, -12],
      [14, -11],
      [9, -4],
      [2, -2],
      [-5, -4],
    ],
    WARM[0],
  );
  pen.stroke(ink, 1.6);
  curve(
    pen,
    [
      [-8, -10.4],
      [2, -7],
      [12, -10.4],
    ],
    false,
  );
  pen.stroke(ink, 0.8);
  line(
    pen,
    [
      [2, -7],
      [2, 0],
    ],
    ink,
    1,
  );
  dot(pen, 2, 0, 1.6, ink);
  if (blink) {
    pen.glow(10, -59, 7, look.thread ? YELLOW_RGB : EMBER_RGB, 1);
    dot(pen, 10, -59, 1.8, CREAM);
  } else dot(pen, 10, -59, 1.6, ink);
}

/** A satellite, turning very slowly as it goes over. */
export const satellite: DrawThing = (pen, look) => {
  pen.save();
  pen.translate(0, -30 + Math.sin(look.time * 0.8 + look.seed) * 1.4);
  pen.rotate(-0.08 + Math.sin(look.time * 0.5 + look.seed) * 0.03);
  pen.translate(0, 30);
  if (look.thread) pen.glow(0, -30, 48, YELLOW_RGB, 0.55);
  panel(pen, -1, look);
  panel(pen, 1, look);
  body(pen, look);
  pen.restore();
};
