import { box, cuts, shape } from '../../pen/marks.js';
import { chance, clamp, mix } from '../../pen/numbers.js';
import type { Pen } from '../../pen/pen.js';
import type { DrawThing, Look } from '../look.js';
import { blaze } from './flames.js';
import { CROWNS, type TreeKind, TREES } from './kinds.js';

const AREA = { left: -66, top: -142, width: 132, height: 156 };

interface Spot {
  readonly x: number;
  readonly y: number;
  readonly width: number;
  readonly height: number;
  /** Farther trees let the sky through. */
  readonly strength: number;
}

/** Where `count` trees stand within the width of one: rows behind each other, the back rows first. */
function wood(count: number): readonly Spot[] {
  if (count <= 1) return [{ x: 0, y: 0, width: 1, height: 1, strength: 1 }];
  const rows = count <= 3 ? 1 : count <= 9 ? 2 : count <= 18 ? 3 : 4;
  const across = Math.ceil(count / rows);
  const width = Math.max(0.3, 1.12 / across ** 0.68);
  // In a wood the trees grow tall and close.
  const height = Math.min(0.84, width * (1 + Math.min(0.8, count / 20)));
  return Array.from({ length: count }, (_, index) => {
    const row = Math.floor(index / across);
    const inRow = Math.min(across, count - row * across);
    const stride = Math.min(46 * width + 6, 92 / Math.max(1, inRow - 0.3));
    const shift = row % 2 === 1 ? stride * 0.45 : 0;
    const lean = 0.86 + chance(index + 3) * 0.28;
    return {
      x: ((index % across) - (inRow - 1) / 2) * stride + shift + (chance(index + 9) - 0.5) * 6,
      y: -row * (rows > 2 ? 13 : 16),
      width: width * lean,
      height: height * lean,
      strength: 1 - row * (0.5 / rows),
    };
  }).reverse();
}

/** What is left standing when a tree goes down. */
function stump(pen: Pen, look: Look): void {
  const { ink, cut } = look.tones;
  shape(
    pen,
    [
      [-12, 2],
      [-7, -6],
      [-6.6, -17],
      [-2.4, -12],
      [0, -20],
      [3, -13],
      [6.6, -16],
      [7, -6],
      [13, 2],
    ],
    ink,
    0.4,
    3,
  );
  cuts(pen, cut, [
    [-4.6, -11, 9, 0.7, Math.PI / 2],
    [2.4, -11, 9, 0.6, Math.PI / 2],
  ]);
}

/** One tree on its spot: standing, on its way down, or lying with its stump beside it. */
function one(pen: Pen, look: Look, kind: TreeKind, spot: Spot, index: number): void {
  const leads = look.count <= 3 || index % 4 === 1;
  const fallen = clamp(look.is('fallen') * 1.5 - chance(index + 21) * 0.5);
  const burning = look.is('burning');
  // It starts slowly and hits the ground fast.
  const down = fallen ** 2;
  pen.save();
  pen.translate(spot.x, spot.y);
  pen.fade(spot.strength);
  pen.scale(spot.width, spot.height);
  if (down > 0) {
    pen.save();
    pen.fade(clamp(fallen * 3));
    pen.translate(-45 * down, 0);
    stump(pen, look);
    pen.restore();
    pen.beginPath();
    pen.rect(-140, -200, 280, 202);
    pen.clip();
    // The broken foot slides off the stump, and the crown comes to rest on its own lower boughs.
    pen.translate(mix(0, -34, down), mix(0, -13, down));
    pen.rotate(down * 1.5);
    pen.scale(mix(1, 0.74, down), mix(1, 0.74, down));
  }
  const variant = index % 3;
  pen.sprite(
    `tree ${kind} ${variant} ${look.tones.ink}`,
    AREA,
    look.detail * Math.max(spot.width, spot.height),
    (sheet) => TREES[kind](sheet, look.tones, variant),
  );
  if (down > 0.5) box(pen, -6, -2, 12, 4, look.tones.ink, 1.4);
  if (burning > 0) blaze(pen, CROWNS[kind], { burning, time: look.time, seed: look.seed + index * 3, leads });
  pen.restore();
}

const kindOf = (look: Look): TreeKind =>
  look.look === 'leafy' || look.look === 'pine' || look.look === 'palm' ? look.look : 'bare';

export const tree: DrawThing = (pen, look) => {
  const whole = Math.ceil(look.count);
  wood(whole).forEach((spot, position) => {
    const index = whole - 1 - position;
    // The newest tree of a growing wood shoots up.
    const grown = index === whole - 1 && whole > 1 ? clamp(look.count - (whole - 1), 0.1, 1) : 1;
    one(pen, look, kindOf(look), { ...spot, height: spot.height * grown }, index);
  });
};
