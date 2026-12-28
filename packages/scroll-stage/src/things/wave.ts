import { curve, cuts, dot, gouge, type Spot } from '../pen/marks.js';
import { chance, TAU } from '../pen/numbers.js';
import type { Pen } from '../pen/pen.js';
import { INK, PAPER, WATER } from '../pen/tones.js';
import type { DrawThing, Look } from './look.js';

type Bend = readonly [ax: number, ay: number, bx: number, by: number, x: number, y: number];

function path(pen: Pen, start: Spot, bends: readonly Bend[]): void {
  pen.beginPath();
  pen.moveTo(...start);
  for (const bend of bends) pen.bezierCurveTo(...bend);
}

/** The body of the sea: a long rising back, a lip that hangs over, and the hollow under it. */
function body(pen: Pen): void {
  path(
    pen,
    [-106, 2],
    [
      [-76, -6, -72, -86, -28, -114],
      [2, -134, 56, -134, 76, -104],
      [84, -92, 84, -82, 80, -74],
      [70, -98, 40, -108, 24, -92],
      [6, -74, 16, -40, 46, -24],
      [66, -13, 86, -10, 106, 2],
    ],
  );
  pen.closePath();
}

/** Lines of water that run up the back and over into the curl. */
function streams(pen: Pen, time: number): void {
  const bands: readonly (readonly [Spot, readonly Bend[], number, string])[] = [
    [
      [-88, 2],
      [
        [-66, -18, -62, -78, -24, -103],
        [2, -120, 40, -122, 62, -106],
      ],
      7,
      WATER,
    ],
    [
      [-70, 2],
      [
        [-54, -22, -50, -70, -18, -90],
        [-4, -100, 12, -106, 30, -106],
      ],
      2,
      PAPER,
    ],
    [
      [-52, 2],
      [
        [-42, -20, -36, -60, -12, -76],
        [-4, -84, 0, -90, 8, -94],
      ],
      8,
      WATER,
    ],
    [[-30, 2], [[-26, -18, -20, -40, -4, -54]], 2, PAPER],
    [[-8, 2], [[-4, -12, 0, -24, 8, -34]], 6, WATER],
    [[12, 2], [[18, -12, 30, -14, 42, -11]], 1.6, PAPER],
    [[-97, 2], [[-72, -12, -70, -70, -42, -96]], 1.4, PAPER],
  ];
  bands.forEach(([start, bends, width, colour], index) => {
    path(pen, start, bends);
    pen.stroke(colour, width + Math.sin(time * 2 + index) * 0.4);
  });
}

/** A claw of foam: three hooked talons that reach out and down. */
function claw(pen: Pen, [x, y]: Spot, angle: number, size: number): void {
  pen.save();
  pen.translate(x, y);
  pen.rotate(angle);
  pen.scale(size);
  pen.beginPath();
  pen.moveTo(-0.55, -0.22);
  pen.bezierCurveTo(-0.1, -0.62, 0.95, -0.5, 1.12, 0.58);
  pen.quadraticCurveTo(0.86, 0.08, 0.6, 0.06);
  pen.quadraticCurveTo(0.76, 0.34, 0.6, 0.82);
  pen.quadraticCurveTo(0.54, 0.24, 0.24, 0.12);
  pen.quadraticCurveTo(0.34, 0.36, 0.1, 0.68);
  pen.quadraticCurveTo(0.14, 0.16, -0.45, 0.24);
  pen.closePath();
  pen.stroke(INK, 2.2 / size);
  pen.fill(PAPER);
  pen.beginPath();
  pen.moveTo(-0.1, -0.2);
  pen.quadraticCurveTo(0.56, -0.3, 0.86, 0.1);
  pen.stroke(WATER, 1.3 / size);
  pen.restore();
}

function crest(pen: Pen, time: number): void {
  const lip: readonly (readonly [x: number, y: number, angle: number, size: number])[] = [
    [-34, -112, -0.9, 13],
    [-14, -124, -0.7, 16],
    [10, -130, -0.35, 19],
    [36, -127, 0, 21],
    [60, -114, 0.45, 22],
    [74, -96, 0.9, 20],
    [78, -80, 1.45, 15],
  ];
  // The white mass the claws grow from.
  curve(pen, [
    [-44, -104],
    [-20, -124],
    [12, -133],
    [48, -128],
    [72, -110],
    [82, -86],
    [72, -92],
    [58, -106],
    [34, -115],
    [6, -115],
    [-22, -106],
  ]);
  pen.fill(PAPER);
  lip.forEach(([x, y, angle, size], index) => claw(pen, [x, y], angle + Math.sin(time * 3 + index) * 0.09, size));
  cuts(pen, WATER, [
    [-30, -108, 34, 1.4, -0.45],
    [4, -121, 34, 1.3, 0.02],
    [42, -119, 30, 1.3, 0.55],
  ]);
}

/** Spray torn off the lip. */
function spray(pen: Pen, { time, tones }: Look): void {
  for (let drop = 0; drop < 28; drop += 1) {
    const age = (((time * 0.45 + chance(drop)) % 1) + 1) % 1;
    const x = 66 + chance(drop + 5) * 34 + age * 14 - (drop % 4) * 9;
    const y = -122 + chance(drop + 9) * 78 + age * age * 34;
    const radius = (0.9 + chance(drop + 2) * 2.2) * (1 - age * 0.6);
    dot(pen, x, y, radius + 0.9, tones.ink);
    dot(pen, x, y, radius, PAPER);
  }
}

/** The smaller sea running before the great one. */
function swell(pen: Pen, time: number): void {
  const edge: Spot[] = [[-108, 4]];
  for (let step = 0; step <= 12; step += 1) {
    const x = -102 + step * 17;
    edge.push([x, -9 - (step % 2) * 9 - Math.sin(step * 2.1 + time * 1.8) * 3]);
  }
  edge.push([108, 4]);
  curve(pen, edge);
  pen.fill(INK);
  pen.beginPath();
  for (let step = 0; step < 12; step += 1) {
    const x = -96 + step * 17;
    gouge(pen, x, -6 - (step % 2) * 7, 17, 1.5, (step % 2 === 0 ? -1 : 1) * 0.35);
  }
  pen.fill(PAPER);
}

/** A great wave about to fall, as in the old Japanese prints. */
export const wave: DrawThing = (pen, look) => {
  const { time } = look;
  const heave = Math.sin(time * TAU * 0.16 + look.seed);
  pen.save();
  pen.scale(1 + heave * 0.012, 1 - heave * 0.018);
  body(pen);
  pen.fill(look.tones.ink);
  pen.save();
  body(pen);
  pen.clip();
  streams(pen, time);
  pen.restore();
  crest(pen, time);
  pen.restore();
  spray(pen, look);
  swell(pen, time);
};
