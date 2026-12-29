import { blob, box, curve, cuts, dot, line, shape, type Spot } from '../../pen/marks.js';
import type { Pen } from '../../pen/pen.js';
import { INK, type Tones, WARM, YELLOW } from '../../pen/tones.js';
import { sweeps } from '../carve.js';
import { lettered, piece, stuffOf, threadGlow, type Stuff } from '../kit.js';
import type { DrawThing } from '../look.js';
import { FEATURES, outlineOf } from '../portrait/profile.js';

/** The head and chest are one piece of pale stone, or of gilded bronze, with a black edge. */
function solid(pen: Pen, spots: readonly Spot[], colour: string): void {
  blob(pen, spots, colour);
  curve(pen, spots);
  pen.stroke(INK, 1.1);
}

/** The head of the portraits, cut in stone: blind eyes and curls, and nobody's likeness. */
function head(pen: Pen, colour: string, shade: string): void {
  pen.save();
  pen.translate(-0.6, -50.4);
  pen.scale(0.34);
  const spots = outlineOf(FEATURES.man, 0);
  blob(pen, spots, colour);
  curve(pen, spots);
  pen.stroke(INK, 3.2);
  // Short locks over the crown and nape, as a sculptor's drill leaves them.
  for (const [x, y] of [
    [-13, -74],
    [-3, -78],
    [8, -74],
    [-17, -65],
    [-7, -68],
    [3, -67],
    [-16, -54],
    [-9, -59],
  ] as const)
    sweeps(pen, shade, [[[x - 5, y + 2], [x, y - 5], [x + 6, y + 1], 2.2]]);
  sweeps(pen, INK, [
    [[8, -58], [13, -61], [18, -58.6], 1.6],
    [[9, -56], [13, -54.6], [17, -56.6], 0.9],
    [[13, -42], [17, -40.6], [20, -41.6], 1.1],
  ]);
  // The ear.
  sweeps(pen, INK, [
    [[-6, -48], [-9, -58], [-2, -55], 1.8],
    [[-5, -51], [-6, -55], [-3, -54], 1],
  ]);
  sweeps(pen, shade, [[[-9, -36], [-1, -30], [10, -29], 2.4]]);
  pen.restore();
}

/** Shoulders cut off in a curve, with a fold of cloth over one of them. */
function chest(pen: Pen, colour: string, shade: string): void {
  solid(
    pen,
    [
      [-7, -58],
      [6, -58],
      [14, -55],
      [16, -49],
      [9, -44.6],
      [0, -43],
      [-9, -44.6],
      [-17, -49],
      [-15, -55],
    ],
    colour,
  );
  for (const [from, through, to] of [
    [
      [-14, -54],
      [-4, -48],
      [10, -46],
    ],
    [
      [-10, -57],
      [-1, -52],
      [13, -49],
    ],
  ] as const)
    sweeps(pen, shade, [[from, through, to, 1.1]]);
  dot(pen, -10.6, -53.4, 1.7, shade);
}

/** A turned pedestal with a plate for the name. */
function pedestal(pen: Pen, sign: string, stuff: Stuff, { ink, cut, paper }: Tones): void {
  box(pen, -17, -6, 34, 7, ink, 0.2);
  shape(
    pen,
    [
      [-13, -6],
      [-10, -11],
      [-9, -34],
      [-12, -38],
      [12, -38],
      [9, -34],
      [10, -11],
      [13, -6],
    ],
    ink,
    0.2,
  );
  box(pen, -15, -44, 30, 6.4, ink, 0.2);
  cuts(pen, cut, [
    [-14, -42.4, 28, 0.6],
    [-15, -3, 30, 0.6],
    [-6.4, -34, 22, 0.5, Math.PI / 2],
  ]);
  piece(
    pen,
    [
      [-8.4, -29],
      [8.4, -29],
      [8.4, -20],
      [-8.4, -20],
    ],
    { ...stuff, body: stuff.thread ? YELLOW : paper },
    0.1,
  );
  if (sign !== '') lettered(pen, sign, { x: 0, y: -22.2, width: 15.4, most: 6.4 }, INK);
  else
    line(
      pen,
      [
        [-5, -24.6],
        [5, -24.6],
      ],
      INK,
      1,
    );
}

/** A stone head and shoulders on a pedestal: what is put up to a great man or woman. */
export const bust: DrawThing = (pen, look) => {
  const stuff = stuffOf(look);
  const colour = stuff.thread ? YELLOW : WARM[0];
  const shade = stuff.thread ? stuff.mid : WARM[2];
  threadGlow(pen, stuff, 0, -60, 40);
  pedestal(pen, look.sign, stuff, look.tones);
  chest(pen, colour, shade);
  head(pen, colour, shade);
};
