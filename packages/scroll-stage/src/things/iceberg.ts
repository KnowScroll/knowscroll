import { cuts, gouge, line, outline, shape, type Spot } from '../pen/marks.js';
import { chance, mix, series } from '../pen/numbers.js';
import type { Pen } from '../pen/pen.js';
import { INK, PAPER, WARM, WATER } from '../pen/tones.js';
import type { DrawThing, Look } from './look.js';

/** The height of the sea on it: only a quarter of the ice stands above. */
const SEA = -128;

const ABOVE: readonly Spot[] = [
  [-66, SEA],
  [-56, -148],
  [-38, -151],
  [-24, -176],
  [-12, -170],
  [4, -200],
  [18, -178],
  [28, -182],
  [42, -152],
  [54, -150],
  [70, SEA],
];

const BELOW: readonly Spot[] = [
  [-66, SEA],
  [70, SEA],
  [88, -108],
  [80, -90],
  [100, -66],
  [86, -44],
  [90, -28],
  [58, -10],
  [30, -14],
  [4, -2],
  [-28, -10],
  [-52, -6],
  [-78, -30],
  [-74, -52],
  [-96, -74],
  [-80, -94],
  [-86, -110],
];

/** The sea, cut open so that the ice under it can be seen. */
function sea(pen: Pen, time: number): void {
  const edge: Spot[] = [];
  for (let step = 0; step <= 20; step += 1) {
    const x = -110 + step * 11;
    edge.push([x, SEA + Math.sin(step * 1.7 + time * 1.4) * 1.5]);
  }
  shape(
    pen,
    [...edge, [108, -86], [112, -52], [98, -20], [70, 0], [-72, 0], [-100, -22], [-112, -58], [-106, -90]],
    WATER,
    1.5,
    3,
  );
  const next = series(44);
  pen.beginPath();
  for (let index = 0; index < 34; index += 1) {
    const depth = next();
    const x = -104 + next() * 182;
    gouge(pen, x, mix(SEA + 9, -6, depth), 12 + next() * 26, 0.9 + depth, 0);
  }
  pen.fill(INK);
}

/** The planes of the sunken ice that are turned from the light. */
const SHADOWS: readonly (readonly Spot[])[] = [
  [
    [-66, SEA],
    [-86, -110],
    [-80, -94],
    [-96, -74],
    [-52, -88],
  ],
  [
    [-74, -52],
    [-78, -30],
    [-52, -6],
    [-28, -10],
    [-40, -48],
  ],
  [
    [18, SEA],
    [70, SEA],
    [88, -108],
    [44, -78],
    [30, -104],
  ],
  [
    [44, -78],
    [88, -108],
    [80, -90],
    [100, -66],
    [86, -44],
    [50, -52],
  ],
  [
    [50, -52],
    [86, -44],
    [90, -28],
    [58, -10],
    [30, -14],
    [4, -2],
    [14, -38],
  ],
];

/** The great mass under the water: pale through the sea, darker on the planes that turn from the light and towards the deep. */
function keel(pen: Pen): void {
  pen.save();
  pen.fade(0.68);
  outline(pen, BELOW, 1.2, 5);
  pen.fill(PAPER);
  pen.restore();
  SHADOWS.forEach((facet, index) => {
    pen.save();
    pen.fade(0.34 + (index % 2) * 0.22);
    outline(pen, facet, 0.8, index + 2);
    pen.fill(WATER);
    pen.restore();
  });
  cuts(pen, PAPER, [
    [18, -124, 50, 1.8, 1.04],
    [-52, -88, 44, 1.5, 3.5],
    [44, -78, 36, 1.5, 1.33],
    [50, -52, 52, 1.4, 2.6],
    [-40, -48, 40, 1.4, 1.28],
    [-52, -88, 54, 1.2, 0.95],
  ]);
}

/** The part above: white in the sun on the left, in shadow on the right. */
function summit(pen: Pen, look: Look): void {
  const { ink } = look.tones;
  outline(pen, ABOVE, 0.9, 8);
  pen.stroke(ink, 2.6);
  pen.fill(PAPER);
  shape(
    pen,
    [
      [4, -200],
      [18, -178],
      [28, -182],
      [42, -152],
      [54, -150],
      [70, SEA],
      [14, SEA],
      [22, -148],
      [8, -166],
    ],
    WARM[0],
    0.8,
    2,
  );
  const next = series(12);
  pen.beginPath();
  for (let index = 0; index < 13; index += 1) {
    const y = -172 + index * 3.4;
    gouge(pen, 20 + next() * 14 + index, y, 12 + next() * 12, 0.9, 1.15);
  }
  pen.fill(WARM[2]);
  line(
    pen,
    [
      [4, -196],
      [8, -166],
      [22, -148],
      [14, SEA],
    ],
    ink,
    1.3,
  );
  cuts(pen, ink, [
    [-24, -174, 26, 1.3, 1.8],
    [-38, -149, 18, 1, 1.35],
    [-6, -163, 30, 0.9, 1.72],
    [-48, -134, 26, 0.8, -0.1],
  ]);
}

/** The piece that breaks away, the crack it leaves, and the water it throws up. */
function calving(pen: Pen, breaking: number, look: Look): void {
  const piece: readonly Spot[] = [
    [34, -168],
    [54, -150],
    [70, SEA],
    [36, SEA],
    [40, -146],
  ];
  const fall = breaking * breaking;
  pen.save();
  pen.translate(breaking * 30, fall * 16);
  pen.translate(48, -140);
  pen.rotate(breaking * 0.75);
  pen.translate(-48, 140);
  outline(pen, piece, 0.8, 5);
  pen.stroke(look.tones.ink, 2.4);
  pen.fill(PAPER);
  cuts(pen, WARM[2], [
    [44, -154, 24, 1, 1.2],
    [50, -140, 16, 0.9, 1.1],
  ]);
  pen.restore();
  line(
    pen,
    [
      [24, -181],
      [32, -158],
      [27, -146],
      [36, SEA],
      [28, -96],
      [38, -70],
    ],
    look.tones.ink,
    2.2 * breaking,
  );
  pen.beginPath();
  for (let drop = 0; drop < 18; drop += 1) {
    const age = (((look.time * 0.9 + chance(drop)) % 1) + 1) % 1;
    const x = 78 + (chance(drop + 3) - 0.5) * 34 + (chance(drop + 7) - 0.4) * age * 30;
    const y = SEA - Math.sin(age * Math.PI) * (10 + chance(drop + 11) * 26) * breaking;
    gouge(pen, x, y, 6 * (1 - age) * breaking + 1, 1.3, 1.4 + (chance(drop) - 0.5));
  }
  for (let ridge = 0; ridge < 5; ridge += 1) gouge(pen, 56 + ridge * 8, SEA - 1 - (ridge % 2) * 2, 17 * breaking, 1.6);
  pen.fill(PAPER);
}

/** An iceberg seen with its sea cut through: the greater part is below. */
export const iceberg: DrawThing = (pen, look) => {
  const breaking = look.is('breaking');
  const bob = Math.sin(look.time * 0.7 + look.seed) * 1.2;
  sea(pen, look.time);
  pen.save();
  pen.translate(0, bob);
  keel(pen);
  summit(pen, look);
  pen.restore();
  if (breaking > 0.01) {
    // The sea closes over where the piece was, then the piece itself is seen coming off.
    calving(pen, breaking, look);
  }
  // The water line, over the ice.
  pen.beginPath();
  for (let ripple = 0; ripple < 15; ripple += 1) {
    const x = -112 + ripple * 15 + Math.sin(look.time * 1.3 + ripple) * 3;
    gouge(pen, x, SEA + (ripple % 2) * 3.4 - 1, 15, 1.3, 0);
  }
  pen.fill(PAPER);
};
