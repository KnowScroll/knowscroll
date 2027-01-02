import { blob, cuts, line, shape, type Spot } from '../../pen/marks.js';
import type { Pen } from '../../pen/pen.js';
import type { Scene } from './scene.js';

/** A full sack on the back, tied at the neck and held over the shoulder. */
export function sack(pen: Pen, { joints, tones }: Scene): void {
  const [sx, sy] = joints.shoulder;
  const x = sx - 6.4;
  const y = sy - 1.2;
  blob(
    pen,
    [
      [sx + 1.4, sy - 4.4],
      [x + 1, y - 7],
      [x - 6.4, y - 3.4],
      [x - 7.2, y + 5],
      [x - 2.6, y + 9.4],
      [x + 3.6, y + 7],
      [x + 5.6, y + 1],
    ],
    tones.ink,
  );
  shape(
    pen,
    [
      [sx + 0.6, sy - 4],
      [sx + 4.6, sy - 6],
      [sx + 4.2, sy - 3],
      [sx + 1.6, sy - 2.4],
    ],
    tones.ink,
    0.3,
  );
  cuts(pen, tones.cut, [
    [x - 5, y - 1.4, 7, 0.55, 1.15],
    [x - 2, y - 4.6, 6, 0.4, 0.35],
    [x - 3.6, y + 6.4, 6.4, 0.4, -0.2],
    [x + 1.6, y - 4.2, 5, 0.35, 0.3],
    [sx + 0.2, sy - 4.6, 2.6, 0.35, 1.9],
  ]);
}

/** A pale pillow, so that the black profile of the sleeper's head stands out against it. */
export function pillow(pen: Pen, { joints, tones }: Scene): void {
  const [x] = joints.head;
  blob(
    pen,
    [
      [x - 8, -0.6],
      [x - 7.6, -6.6],
      [x - 2, -5.8],
      [x + 3.4, -7],
      [x + 4.8, -0.4],
      [x - 1.6, 0.2],
    ],
    tones.paper,
  );
  pen.stroke(tones.ink, 0.8);
  cuts(pen, tones.ink, [
    [x - 7, -4.8, 3.4, 0.35, 0.75],
    [x + 3, -5.2, 3, 0.3, 2.25],
    [x - 6.8, -1.6, 3, 0.3, -0.4],
  ]);
}

/** The blanket drawn over a sleeper, rising and falling with the breath. */
export function blanket(pen: Pen, { joints, tones, time }: Scene): void {
  const breath = Math.sin(time * 1.3) * 0.6;
  const from = joints.shoulder[0] + 0.6;
  const to = Math.max(joints.nearLeg.ankle[0], joints.farLeg.ankle[0], joints.nearLeg.knee[0]) + 4.6;
  const wide = to - from;
  blob(
    pen,
    [
      [from, -1],
      [from + 0.6, -8.4 - breath],
      [from + wide * 0.3, -11.6 - breath],
      [from + wide * 0.58, -10.4],
      [from + wide * 0.8, -11],
      [to, -4.6],
      [to + 0.8, -0.6],
      [from + wide * 0.5, 0.2],
    ],
    tones.ink,
  );
  cuts(pen, tones.cut, [
    [from + 1.6, -7.6 - breath, wide * 0.36, 0.55, -0.16],
    [from + wide * 0.36, -9.2, wide * 0.34, 0.5, 0.34],
    [from + wide * 0.7, -9, wide * 0.24, 0.5, 0.62],
    [from + 3, -3.4, wide * 0.42, 0.45, 0.06],
    [from + wide * 0.52, -4.8, wide * 0.36, 0.45, 0.2],
  ]);
  line(
    pen,
    [
      [from + 0.9, -7.8 - breath],
      [from + 2.2, -1],
    ],
    tones.paper,
    0.9,
  );
}

/** The cuts that a carver sets beside a thing that drops: it was up there a moment ago. */
export function dropping(pen: Pen, { joints, tones }: Scene): void {
  const marks: readonly Spot[] = [
    [joints.shoulder[0] + 9, joints.shoulder[1] - 12],
    [joints.shoulder[0] + 3, joints.shoulder[1] - 16],
    [joints.hip[0] + 13, joints.hip[1] - 9],
  ];
  cuts(
    pen,
    tones.ink,
    marks.map(([x, y], index) => [x, y, 8 - index, 0.7, -Math.PI / 2 + 0.34] as const),
  );
}
