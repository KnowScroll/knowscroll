/** What people of rank and leisure carry, and a keeper's lamp. */
import { blob, box, cuts, dot, line, ring, shape, type Spot } from '../../pen/marks.js';
import type { Pen } from '../../pen/pen.js';
import { CREAM, type Tones } from '../../pen/tones.js';
import type { Joints } from './skeleton.js';

const handOf = (joints: Joints): Spot => joints.nearArm.hand;

/** The light of the lamp lies behind its bearer: not the thread, so it is cream. */
export function lampLight(pen: Pen, joints: Joints): void {
  const [x, y] = handOf(joints);
  pen.glow(x + 0.4, y + 6.4, 17, [235, 216, 172], 0.7);
}

export function lantern(pen: Pen, joints: Joints, tones: Tones): void {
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

export function flask(pen: Pen, joints: Joints, tones: Tones): void {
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

export function sceptre(pen: Pen, joints: Joints, tones: Tones): void {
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
export function parasol(pen: Pen, joints: Joints, tones: Tones): void {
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

export function phone(pen: Pen, joints: Joints, tones: Tones): void {
  const [x, y] = handOf(joints);
  pen.save();
  pen.translate(x + 0.8, y - 1.6);
  pen.rotate(0.42);
  box(pen, -1.4, -2.8, 3, 5.4, tones.ink, 0);
  box(pen, -0.3, -2.2, 1.4, 4.2, tones.paper, 0);
  pen.restore();
}

export function basket(pen: Pen, joints: Joints, tones: Tones): void {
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

/** A paper carrier bag with cord handles: shopping as it is done today. */
export function shopping(pen: Pen, joints: Joints, tones: Tones): void {
  const [x, y] = handOf(joints);
  line(
    pen,
    [
      [x - 2, y + 4.4],
      [x, y],
      [x + 2.4, y + 4.4],
    ],
    tones.ink,
    0.6,
  );
  const bag: readonly Spot[] = [
    [x - 3.8, y + 4],
    [x + 4, y + 4],
    [x + 4.8, y + 12.4],
    [x - 4.4, y + 12.4],
  ];
  shape(pen, bag, tones.paper, 0.15);
  line(pen, [...bag, bag[0]!], tones.ink, 0.9);
  box(pen, x - 2, y + 7, 4.4, 2.4, tones.ink, 0);
}

/** A phone held up at arm's length to take a picture: the sign of a crowd of today. */
export function filming(pen: Pen, joints: Joints, tones: Tones): void {
  const [x, y] = handOf(joints);
  box(pen, x + 0.2, y - 6.6, 2.6, 7.4, tones.ink, 0);
  box(pen, x + 0.8, y - 5.8, 1.4, 5.6, tones.paper, 0);
}

/** A clay jar with two handles, carried on the shoulder. */
export function amphora(pen: Pen, joints: Joints, tones: Tones): void {
  const [x, y] = [joints.shoulder[0] - 3.4, joints.shoulder[1] - 3];
  const jar: readonly Spot[] = [
    [x - 1.4, y - 9.6],
    [x + 1.4, y - 9.6],
    [x + 1.2, y - 6.6],
    [x + 4.2, y - 3.4],
    [x + 2.6, y + 2.4],
    [x, y + 5],
    [x - 2.6, y + 2.4],
    [x - 4.2, y - 3.4],
    [x - 1.2, y - 6.6],
  ];
  blob(pen, jar, tones.mid);
  line(pen, [...jar, jar[0]!], tones.ink, 0.8);
  for (const side of [-1, 1])
    line(
      pen,
      [
        [x + side * 1.4, y - 9],
        [x + side * 3.6, y - 7.4],
        [x + side * 2.6, y - 4.8],
      ],
      tones.ink,
      0.9,
    );
  line(
    pen,
    [
      [x - 3.6, y - 2.4],
      [x + 3.6, y - 2.4],
    ],
    tones.ink,
    0.9,
  );
}
