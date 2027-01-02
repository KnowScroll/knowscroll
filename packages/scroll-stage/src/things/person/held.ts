import { blob, cuts, dot, line, shape, type Spot } from '../../pen/marks.js';
import type { Pen } from '../../pen/pen.js';
import type { Tones } from '../../pen/tones.js';
import type { Joints, Limb } from './skeleton.js';
import { carbine, longsword, musket, rifle, pike, shield, spear, spearRaised } from './held-arms.js';
import {
  basket,
  flask,
  lampLight,
  lantern,
  parasol,
  phone,
  sceptre,
  shopping,
  amphora,
  filming,
} from './held-finery.js';
import type { Held } from './wardrobe.js';

export interface HeldThing {
  /** How the near arm is held while it carries this. */
  readonly arm: Limb;
  /** Where the thing is drawn: behind the whole person, or in the near hand. */
  readonly behind?: (pen: Pen, joints: Joints, tones: Tones) => void;
  readonly inHand?: (pen: Pen, joints: Joints, tones: Tones) => void;
  /** A weapon is not put down to cheer: this is how it is held up then. */
  readonly raised?: (pen: Pen, joints: Joints, tones: Tones) => void;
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

export const HELD: Readonly<Record<Exclude<Held, 'nothing'>, HeldThing>> = {
  cane: { arm: [24, 26], inHand: cane },
  stick: { arm: [30, 36], inHand: stick },
  bundle: { arm: [40, 112], inHand: bundle },
  musket: { arm: [14, 98], inHand: musket },
  spear: { arm: [32, 62], inHand: spear, behind: shield, raised: spearRaised },
  lantern: { arm: [34, 40], inHand: lantern, behind: lampLight },
  fork: { arm: [30, 62], inHand: fork },
  ladle: { arm: [20, 66], inHand: ladle },
  flask: { arm: [32, 76], inHand: flask },
  sceptre: { arm: [28, 66], inHand: sceptre },
  parasol: { arm: [20, 34], inHand: parasol },
  phone: { arm: [18, 92], inHand: phone },
  basket: { arm: [20, 30], inHand: basket },
  pike: { arm: [30, 66], inHand: pike, raised: spearRaised },
  longsword: { arm: [30, 52], inHand: longsword },
  shopping: { arm: [8, 14], inHand: shopping },
  filming: { arm: [78, 66], inHand: filming },
  amphora: { arm: [66, 128], inHand: amphora },
  rifle: { arm: [14, 98], inHand: rifle },
  carbine: { arm: [6, 84], inHand: carbine },
  // Hands folded into the wide sleeves.
  clasp: { arm: [24, 80] },
};
