import { blob, box, cuts, dot, line, ring, shape, type Spot } from '../../pen/marks.js';
import type { Pen } from '../../pen/pen.js';
import { CREAM, type Tones } from '../../pen/tones.js';
import type { Joints, Limb } from './skeleton.js';
import { musket, shield, spear } from './held-arms.js';
import type { Held } from './wardrobe.js';

export interface HeldThing {
  /** How the near arm is held while it carries this. */
  readonly arm: Limb;
  /** Where the thing is drawn: behind the whole person, or in the near hand. */
  readonly behind?: (pen: Pen, joints: Joints, tones: Tones) => void;
  readonly inHand?: (pen: Pen, joints: Joints, tones: Tones) => void;
}

const handOf = (joints: Joints): Spot => joints.nearArm.hand;

function cane(pen: Pen, joints: Joints, tones: Tones): void {
  const [x, y] = handOf(joints);
  line(
    pen,
    [
      [x - 0.6, y - 0.8],
      [x + 2.6, -0.2],
    ],
    tones.ink,
    0.9,
  );
  dot(pen, x - 0.8, y - 1.3, 1.1, tones.ink);
  dot(pen, x - 0.8, y - 1.5, 0.45, tones.cut);
}

function stick(pen: Pen, joints: Joints, tones: Tones): void {
  const [x, y] = handOf(joints);
  line(
    pen,
    [
      [x - 2.4, y - 0.2],
      [x - 1, y - 1.6],
      [x + 0.4, y - 0.8],
      [x + 2.8, -0.2],
    ],
    tones.ink,
    1.35,
  );
  cuts(pen, tones.cut, [[x + 0.8, y + 2, 5, 0.25, 1.45]]);
}

/** A bundle knotted to the end of a stick that lies over the shoulder. */
function bundle(pen: Pen, joints: Joints, tones: Tones): void {
  const [hx, hy] = handOf(joints);
  const x = joints.shoulder[0] - 9.6;
  const y = joints.shoulder[1] - 3.4;
  line(
    pen,
    [
      [hx + 2, hy + 1],
      [x, y],
    ],
    tones.ink,
    1.2,
  );
  blob(
    pen,
    [
      [x - 1, y - 3],
      [x - 6, y - 1.6],
      [x - 6.4, y + 4],
      [x - 1.6, y + 6.6],
      [x + 2.8, y + 4],
      [x + 1.6, y - 0.6],
    ],
    tones.ink,
  );
  shape(
    pen,
    [
      [x, y - 1],
      [x - 1.4, y - 5.2],
      [x + 1.2, y - 3.6],
      [x + 3.6, y - 4.4],
      [x + 1.4, y - 0.4],
    ],
    tones.ink,
    0.2,
  );
  cuts(pen, tones.cut, [
    [x - 4.8, y + 0.4, 5.4, 0.45, 0.75],
    [x - 5, y + 3, 4, 0.35, 0.5],
    [x - 0.4, y - 0.4, 3, 0.3, 2.4],
  ]);
}

/** The light of the lamp lies behind its bearer: not the thread, so it is cream. */
function lampLight(pen: Pen, joints: Joints): void {
  const [x, y] = handOf(joints);
  pen.glow(x + 0.4, y + 6.4, 17, [235, 216, 172], 0.7);
}

function lantern(pen: Pen, joints: Joints, tones: Tones): void {
  const [x, y] = handOf(joints);
  ring(pen, x + 0.4, y + 1.6, 1.4, 0.6, tones.ink);
  shape(
    pen,
    [
      [x - 2.6, y + 4.4],
      [x + 0.4, y + 2.4],
      [x + 3.4, y + 4.4],
    ],
    tones.ink,
    0,
  );
  box(pen, x - 2, y + 4.4, 4.8, 5.4, tones.ink, 0);
  box(pen, x - 1.1, y + 5.2, 3, 3.8, CREAM, 0);
  line(
    pen,
    [
      [x + 0.4, y + 5.2],
      [x + 0.4, y + 9],
    ],
    tones.ink,
    0.45,
  );
  box(pen, x - 2.4, y + 9.6, 5.6, 1.2, tones.ink, 0);
}

function fork(pen: Pen, joints: Joints, tones: Tones): void {
  const [x] = handOf(joints);
  line(
    pen,
    [
      [x + 1.8, -0.2],
      [x - 0.8, -42],
    ],
    tones.ink,
    1.1,
  );
  line(
    pen,
    [
      [x - 3.8, -48.6],
      [x - 3, -43],
      [x + 1.6, -43],
      [x + 1.2, -48.8],
    ],
    tones.ink,
    0.95,
  );
  line(
    pen,
    [
      [x - 0.8, -42],
      [x - 1.3, -49.4],
    ],
    tones.ink,
    0.95,
  );
}

function ladle(pen: Pen, joints: Joints, tones: Tones): void {
  const [x, y] = handOf(joints);
  line(
    pen,
    [
      [x - 1, y + 1],
      [x + 4.4, y - 6],
    ],
    tones.ink,
    1,
  );
  pen.beginPath();
  pen.arc(x + 5.2, y - 7, 2.3, 0.6, Math.PI + 0.6);
  pen.closePath();
  pen.fill(tones.ink);
  cuts(pen, tones.cut, [[x + 4, y - 7.2, 2.6, 0.3, 0.6]]);
}

function flask(pen: Pen, joints: Joints, tones: Tones): void {
  const [x, y] = handOf(joints);
  const spots: readonly Spot[] = [
    [x - 0.1, y - 6.4],
    [x + 1.9, y - 6.4],
    [x + 1.9, y - 3.6],
    [x + 4, y + 1.2],
    [x - 2.2, y + 1.2],
    [x - 0.1, y - 3.6],
  ];
  shape(pen, spots, tones.ink, 0);
  cuts(pen, tones.paper, [
    [x - 1.3, y - 0.5, 4.4, 0.75],
    [x + 0.4, y - 5.4, 3.4, 0.3, 1.75],
  ]);
  dot(pen, x + 1.6, y - 2.2, 0.4, tones.paper);
}

function sceptre(pen: Pen, joints: Joints, tones: Tones): void {
  const [x, y] = handOf(joints);
  line(
    pen,
    [
      [x - 1.2, y + 5],
      [x + 1.6, y - 10],
    ],
    tones.ink,
    1.15,
  );
  dot(pen, x + 2, y - 12, 2.2, tones.ink);
  line(
    pen,
    [
      [x + 2.4, y - 14],
      [x + 2.9, y - 16.8],
    ],
    tones.ink,
    0.8,
  );
  line(
    pen,
    [
      [x + 1.3, y - 15.8],
      [x + 4, y - 15.3],
    ],
    tones.ink,
    0.8,
  );
  cuts(pen, tones.paper, [
    [x + 0.2, y - 12.3, 3.6, 0.4, 0.15],
    [x - 0.2, y + 0.4, 3, 0.25, -1.4],
  ]);
}

/** A furled parasol, held like a cane. */
function parasol(pen: Pen, joints: Joints, tones: Tones): void {
  const [x, y] = handOf(joints);
  line(
    pen,
    [
      [x - 1.6, y - 1.6],
      [x - 0.2, y - 2.8],
      [x + 0.8, y],
      [x + 5.4, -0.4],
    ],
    tones.ink,
    0.75,
  );
  shape(
    pen,
    [
      [x + 0.6, y + 1.4],
      [x + 3.4, y + 4.6],
      [x + 4.8, -3.6],
    ],
    tones.ink,
    0,
  );
  cuts(pen, tones.cut, [[x + 1.6, y + 3, 9, 0.25, 1.25]]);
}

function phone(pen: Pen, joints: Joints, tones: Tones): void {
  const [x, y] = handOf(joints);
  pen.save();
  pen.translate(x + 0.8, y - 1.6);
  pen.rotate(0.42);
  box(pen, -1.4, -2.8, 3, 5.4, tones.ink, 0);
  box(pen, -0.3, -2.2, 1.4, 4.2, tones.paper, 0);
  pen.restore();
}

function basket(pen: Pen, joints: Joints, tones: Tones): void {
  const [x, y] = handOf(joints);
  pen.beginPath();
  pen.arc(x + 1, y + 4.4, 4.2, Math.PI, 0);
  pen.stroke(tones.ink, 0.9);
  shape(
    pen,
    [
      [x - 4, y + 4],
      [x + 6, y + 4],
      [x + 4.4, y + 9.6],
      [x - 2.6, y + 9.6],
    ],
    tones.ink,
    0.2,
  );
  cuts(pen, tones.cut, [
    [x - 3.4, y + 5.4, 8.8, 0.35],
    [x - 1.8, y + 6.4, 2.6, 0.3, 1.4],
    [x + 0.8, y + 6.4, 2.6, 0.3, 1.55],
    [x + 3.4, y + 6.4, 2.6, 0.3, 1.75],
    [x - 2.8, y + 7.8, 7.4, 0.3],
  ]);
}

export const HELD: Readonly<Record<Exclude<Held, 'nothing'>, HeldThing>> = {
  cane: { arm: [24, 26], inHand: cane },
  stick: { arm: [30, 36], inHand: stick },
  bundle: { arm: [40, 112], inHand: bundle },
  musket: { arm: [14, 98], inHand: musket },
  spear: { arm: [32, 62], inHand: spear, behind: shield },
  lantern: { arm: [34, 40], inHand: lantern, behind: lampLight },
  fork: { arm: [30, 62], inHand: fork },
  ladle: { arm: [20, 66], inHand: ladle },
  flask: { arm: [32, 76], inHand: flask },
  sceptre: { arm: [28, 66], inHand: sceptre },
  parasol: { arm: [20, 34], inHand: parasol },
  phone: { arm: [18, 92], inHand: phone },
  basket: { arm: [20, 30], inHand: basket },
  // Hands folded into the wide sleeves.
  clasp: { arm: [24, 80] },
};
