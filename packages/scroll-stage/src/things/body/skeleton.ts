import { blob, curve, dot, line, type Spot } from '../../pen/marks.js';
import type { Pen } from '../../pen/pen.js';
import type { DrawThing, Look } from '../look.js';

/** A long bone: a shaft that swells into a knob at each end. */
function bone(pen: Pen, from: Spot, to: Spot, width: number, { tones }: Look): void {
  const knob = width * 0.78;
  line(pen, [from, to], tones.ink, width + 1.3);
  for (const [x, y] of [from, to]) dot(pen, x, y, knob + 0.6, tones.ink);
  line(pen, [from, to], tones.paper, width * 0.8);
  for (const [x, y] of [from, to]) dot(pen, x, y, knob, tones.paper);
}

function skull(pen: Pen, { tones }: Look): void {
  const { ink, paper } = tones;
  blob(
    pen,
    [
      [-7, -92],
      [-6, -97.4],
      [0, -99.4],
      [6, -97.4],
      [7, -92],
      [5.4, -88],
      [4, -87],
      [3.4, -83.6],
      [0, -82.4],
      [-3.4, -83.6],
      [-4, -87],
      [-5.4, -88],
    ],
    paper,
  );
  pen.stroke(ink, 0.9);
  for (const side of [-1, 1]) {
    blob(
      pen,
      [
        [side * 1, -93],
        [side * 3, -94.2],
        [side * 5.2, -92.6],
        [side * 4.4, -90],
        [side * 1.6, -90],
      ],
      ink,
    );
  }
  blob(
    pen,
    [
      [0, -90],
      [1.3, -87.4],
      [-1.3, -87.4],
    ],
    ink,
  );
  line(
    pen,
    [
      [-3.4, -85.4],
      [3.4, -85.4],
    ],
    ink,
    0.6,
  );
  for (let tooth = -2; tooth <= 2; tooth += 1)
    line(
      pen,
      [
        [tooth * 1.3, -86.8],
        [tooth * 1.3, -84],
      ],
      ink,
      0.5,
    );
}

/** Ribs sweeping round from the spine to the breastbone. */
function cage(pen: Pen, { tones }: Look): void {
  const { ink, paper } = tones;
  for (let pair = 0; pair < 6; pair += 1) {
    const y = -77 + pair * 3.7;
    const wide = 6.6 + Math.sin((pair + 1) * 0.5) * 3.6;
    for (const side of [-1, 1]) {
      const rib: Spot[] = [
        [side * 1, y - 1],
        [side * wide * 0.7, y - 1.4],
        [side * wide, y + 1.6],
        [side * wide * 0.66, y + 4],
        [side * 2, y + 3],
      ];
      curve(pen, pair < 5 ? rib : rib.slice(0, 4), false);
      pen.stroke(ink, 2.5);
      pen.stroke(paper, 1.2);
    }
  }
  // The breastbone down the middle.
  line(
    pen,
    [
      [0, -77],
      [0, -62],
    ],
    ink,
    3.3,
  );
  line(
    pen,
    [
      [0, -77],
      [0, -62],
    ],
    paper,
    1.8,
  );
}

/** The column of the back, bone on bone. */
function spine(pen: Pen, { tones }: Look): void {
  for (let link = 0; link < 14; link += 1) {
    const y = -82 + link * 2.6;
    const wide = 2 + (link > 8 ? (link - 8) * 0.28 : 0);
    blob(
      pen,
      [
        [-wide, y],
        [wide, y],
        [wide * 0.8, y + 2.1],
        [-wide * 0.8, y + 2.1],
      ],
      tones.paper,
    );
    pen.stroke(tones.ink, 0.6);
  }
}

function hips(pen: Pen, { tones }: Look): void {
  const { ink, paper } = tones;
  for (const side of [-1, 1]) {
    blob(
      pen,
      [
        [side * 1, -48],
        [side * 7, -54],
        [side * 11.6, -52],
        [side * 10, -47],
        [side * 6, -42],
        [side * 1.4, -42],
      ],
      paper,
    );
    pen.stroke(ink, 0.9);
    dot(pen, side * 5, -45, 1.3, ink);
  }
  blob(
    pen,
    [
      [-2.6, -48],
      [2.6, -48],
      [0, -41],
    ],
    paper,
  );
  pen.stroke(ink, 0.8);
}

/** An arm, its hand spread into fingers. */
function arm(pen: Pen, side: -1 | 1, look: Look): void {
  const [elbow, wrist]: readonly [Spot, Spot] = [
    [side * 15, -59],
    [side * 16.4, -44],
  ];
  bone(pen, [side * 11.6, -76], elbow, 2.6, look);
  bone(pen, [side * 14.4, -57.6], [side * 15.6, -44.4], 1.3, look);
  bone(pen, [side * 16, -58], [side * 17.6, -44.6], 1.3, look);
  for (let finger = 0; finger < 4; finger += 1) {
    const tip: Spot = [wrist[0] + side * (finger - 1) * 1.7, wrist[1] + 8 - Math.abs(finger - 1.5)];
    line(pen, [wrist, tip], look.tones.ink, 2);
    line(pen, [wrist, tip], look.tones.paper, 0.8);
  }
}

function leg(pen: Pen, side: -1 | 1, look: Look): void {
  bone(pen, [side * 6, -44], [side * 6.6, -24], 3.2, look);
  dot(pen, side * 6.6, -22.6, 2, look.tones.ink);
  dot(pen, side * 6.6, -22.6, 1.2, look.tones.paper);
  bone(pen, [side * 6.2, -20.6], [side * 6.6, -3.6], 2.2, look);
  bone(pen, [side * 8.6, -20], [side * 8.2, -4], 0.9, look);
  blob(
    pen,
    [
      [side * 4.6, -3.6],
      [side * 8.6, -3.6],
      [side * 14, -0.6],
      [side * 4.6, -0.2],
    ],
    look.tones.paper,
  );
  pen.stroke(look.tones.ink, 0.8);
}

function frame(pen: Pen, look: Look): void {
  spine(pen, look);
  for (const side of [-1, 1] as const) {
    leg(pen, side, look);
    arm(pen, side, look);
    // Collar bones.
    bone(pen, [side * 1.6, -79.4], [side * 11, -77.6], 1.5, look);
  }
  cage(pen, look);
  hips(pen, look);
  skull(pen, look);
}

/** A skeleton as it is shown in a cabinet: standing, or laid out on its back. */
export const skeleton: DrawThing = (pen, look) => {
  const lying = look.is('lying');
  pen.save();
  // It tips over about its middle and comes to rest along the ground, its head to the left.
  pen.translate(lying * 50, -lying * 16);
  pen.rotate((-lying * Math.PI) / 2);
  frame(pen, look);
  pen.restore();
};
