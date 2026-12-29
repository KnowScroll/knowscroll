import { blob, cuts, dot, line, shape, type Spot } from '../../pen/marks.js';
import type { Pen } from '../../pen/pen.js';
import type { Tones } from '../../pen/tones.js';
import type { Joints } from './skeleton.js';

export function musket(pen: Pen, joints: Joints, tones: Tones): void {
  const [hx, hy] = joints.nearArm.hand;
  const top: Spot = [joints.shoulder[0] - 6.4, joints.shoulder[1] - 14];
  line(pen, [[hx, hy], top], tones.ink, 1.15);
  shape(
    pen,
    [
      [hx - 2, hy - 1.6],
      [hx + 0.6, hy - 2.6],
      [hx + 3.8, hy + 2.6],
      [hx + 1.4, hy + 4.4],
    ],
    tones.ink,
    0,
  );
  line(pen, [top, [top[0] - 2, top[1] - 4.6]], tones.ink, 0.55);
  cuts(pen, tones.paper, [[top[0] - 0.4, top[1] - 0.8, 4, 0.3, -1.95]]);
}

export function spear(pen: Pen, joints: Joints, tones: Tones): void {
  const [x] = joints.nearArm.hand;
  line(
    pen,
    [
      [x + 0.6, -0.2],
      [x + 0.6, -50],
    ],
    tones.ink,
    1,
  );
  shape(
    pen,
    [
      [x + 0.6, -56.6],
      [x + 2.5, -51.8],
      [x + 0.6, -48.6],
      [x - 1.3, -51.8],
    ],
    tones.ink,
    0,
  );
  cuts(pen, tones.paper, [[x + 0.6, -55, 5.4, 0.35, Math.PI / 2]]);
}

/** The tall curved shield of a legion, on the far arm. */
export function shield(pen: Pen, joints: Joints, tones: Tones): void {
  const x = joints.hip[0] + 5;
  const y = joints.hip[1];
  blob(
    pen,
    [
      [x - 1, y - 12.6],
      [x + 4.6, y - 11.4],
      [x + 6, y - 1],
      [x + 4.4, y + 10.4],
      [x - 1.2, y + 11.4],
      [x - 2, y],
    ],
    tones.ink,
  );
  line(
    pen,
    [
      [x + 3.2, y - 10],
      [x + 4.4, y - 1],
      [x + 3, y + 8.8],
    ],
    tones.cut,
    0.55,
  );
  cuts(pen, tones.paper, [
    [x + 4, y - 4.4, 4, 0.4, 1.9],
    [x + 4, y + 3, 4, 0.4, 1.25],
  ]);
}

/** A pike stands far over its bearer's head: in a crowd they make a wood of poles. */
export function pike(pen: Pen, joints: Joints, tones: Tones): void {
  const [x] = joints.nearArm.hand;
  line(
    pen,
    [
      [x + 0.6, -0.2],
      [x - 1.4, -62],
    ],
    tones.ink,
    0.95,
  );
  shape(
    pen,
    [
      [x - 1.6, -68.4],
      [x + 0.1, -64],
      [x - 1.4, -61.4],
      [x - 3, -64],
    ],
    tones.ink,
    0,
  );
  cuts(pen, tones.paper, [[x - 1.5, -67, 4.6, 0.3, 1.6]]);
}

/** A long sword grounded before its owner, both hands free to rest on it. */
export function longsword(pen: Pen, joints: Joints, tones: Tones): void {
  const [x, y] = joints.nearArm.hand;
  const tip: Spot = [x + 5, -0.4];
  shape(
    pen,
    [[x - 1.4, y + 0.6], [x + 1.8, y - 0.4], [tip[0] + 0.8, tip[1] - 3.4], tip, [tip[0] - 2, tip[1] - 2.6]],
    tones.ink,
    0,
  );
  line(
    pen,
    [
      [x + 0.4, y + 2],
      [tip[0] - 0.3, tip[1] - 3],
    ],
    tones.paper,
    0.9,
  );
  line(
    pen,
    [
      [x - 4.2, y + 2.4],
      [x + 4.4, y - 0.6],
    ],
    tones.ink,
    1.7,
  );
  line(
    pen,
    [
      [x, y],
      [x - 1.4, y - 4],
    ],
    tones.ink,
    1.4,
  );
  dot(pen, x - 1.6, y - 4.6, 1.2, tones.ink);
}

/** A spear or a pike shaken over the head. */
export function spearRaised(pen: Pen, joints: Joints, tones: Tones): void {
  const [x, y] = joints.nearArm.hand;
  line(
    pen,
    [
      [x - 6, y + 14],
      [x + 7, y - 19],
    ],
    tones.ink,
    1,
  );
  shape(
    pen,
    [
      [x + 9.4, y - 25],
      [x + 9, y - 19.6],
      [x + 6.6, y - 18],
      [x + 5.8, y - 20.6],
    ],
    tones.ink,
    0,
  );
}
