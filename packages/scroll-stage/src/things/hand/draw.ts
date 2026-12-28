import { blob, cuts, dot, line, ring, shape, type Spot } from '../../pen/marks.js';
import type { Pen } from '../../pen/pen.js';
import type { Tones } from '../../pen/tones.js';
import { segment } from '../person/limbs.js';
import { sweeps } from '../portrait/carve.js';
import type { Digit, HandPose } from './poses.js';

/** Bone lengths and the widths at each joint. */
interface Bones {
  readonly lengths: readonly [number, number, number];
  readonly widths: readonly [number, number, number, number];
}

const FINGERS: readonly [Bones, Bones, Bones, Bones] = [
  { lengths: [17, 12, 10], widths: [11.8, 10, 8.8, 7.2] },
  { lengths: [19, 13, 11], widths: [11.8, 10.2, 9, 7.4] },
  { lengths: [17, 12, 10], widths: [11.2, 9.8, 8.6, 7] },
  { lengths: [13, 10, 9], widths: [10.4, 8.8, 7.6, 6.2] },
];
const THUMB: Bones = { lengths: [14, 14, 11], widths: [17, 12, 10, 7.6] };

/** The four joints of a digit, from its root to its tip. */
export function joints({ base, bends }: Digit, { lengths }: Bones): readonly [Spot, Spot, Spot, Spot] {
  let angle = 0;
  let [x, y] = base;
  const next = (bone: 0 | 1 | 2): Spot => {
    angle += (bends[bone] * Math.PI) / 180;
    x += Math.cos(angle) * lengths[bone];
    y += Math.sin(angle) * lengths[bone];
    return [x, y];
  };
  return [base, next(0), next(1), next(2)];
}

export const indexBones = FINGERS[0];
export const thumbBones = THUMB;

/** How much of the palm's creases and of the nails shows. */
export interface Show {
  readonly palm: number;
  readonly nails: number;
}

/** The solid shape of a digit, grown by `more` on every side. */
function fillDigit(pen: Pen, spots: readonly Spot[], widths: Bones['widths'], more: number, colour: string): void {
  for (const bone of [0, 1, 2] as const) {
    const from = widths[bone] + more * 2;
    const to = widths[bone + 1]! + more * 2;
    segment(pen, spots[bone]!, spots[bone + 1]!, [from, (from + to) / 2.1, to], colour);
  }
}

function drawDigit(pen: Pen, digit: Digit, bones: Bones, nails: number, { ink, cut }: Tones): void {
  const spots = joints(digit, bones);
  const { widths } = bones;
  fillDigit(pen, spots, widths, 0, ink);
  // A light along the two nearer bones on the side that meets the neighbour, and a crease at the middle joint.
  for (const bone of [0, 1] as const) {
    const [from, to] = [spots[bone], spots[bone + 1]!];
    const angle = Math.atan2(to[1] - from[1], to[0] - from[0]);
    const length = Math.hypot(to[0] - from[0], to[1] - from[1]);
    const side = widths[bone + 1]! / 2 - 1.2;
    const x = from[0] + Math.cos(angle) * length * 0.2 + Math.sin(angle) * side;
    const y = from[1] + Math.sin(angle) * length * 0.2 - Math.cos(angle) * side;
    cuts(pen, cut, [[x, y, length * 0.66, 0.6, angle]]);
    if (bone === 1) {
      const half = widths[bone] * 0.28;
      cuts(pen, cut, [
        [from[0] + Math.sin(angle) * half, from[1] - Math.cos(angle) * half, half * 1.8, 0.4, angle + 1.5],
      ]);
    }
  }
  if (nails > 0.05) {
    const [from, to] = [spots[2], spots[3]];
    const angle = Math.atan2(to[1] - from[1], to[0] - from[0]);
    pen.save();
    pen.translate(to[0], to[1]);
    pen.rotate(angle);
    pen.fade(nails);
    pen.beginPath();
    pen.ellipse(-2.6, -widths[3] * 0.22, 2.7, widths[3] * 0.15, 0, 0, Math.PI * 2);
    pen.fill(cut);
    pen.restore();
  }
}

const PALM: readonly Spot[] = [
  [-2, -11.6],
  [9, -15.6],
  [22, -16.6],
  [30, -11],
  [33.6, -2.4],
  [32, 7.4],
  [27, 16.6],
  [13, 17],
  [-2, 12.2],
];

function drawPalm(pen: Pen, show: Show, { ink, cut, mid }: Tones): void {
  blob(pen, PALM, ink);
  pen.save();
  pen.fade(0.35 + 0.65 * show.palm);
  // The lines of the palm and the pad under the thumb.
  sweeps(pen, cut, [
    [[25, 13.6], [21, 1], [25.6, -11], 0.8],
    [[22, 9], [14, -1], [11, -12.6], 0.85],
    [[4, 7], [10, -1], [22, -7], 0.6],
    [[1, -7], [11, -2], [13, 9], 0.9],
  ]);
  sweeps(pen, mid, [
    [[3, 11], [13, 13.6], [22, 11.6], 0.9],
    [[2, -3], [5, 2], [5, 8], 0.6],
  ]);
  pen.restore();
}

/** The four fingers, which lie behind the palm's edge and behind whatever is held. Only the first shows its nail. */
export function drawFingers(pen: Pen, pose: HandPose, { nails }: Show, tones: Tones): void {
  for (const finger of [3, 2, 1, 0] as const)
    drawDigit(pen, pose.fingers[finger], FINGERS[finger], finger === 0 ? nails : 0, tones);
}

/** The palm and the thumb, which is nearest. */
export function drawPalmAndThumb(pen: Pen, pose: HandPose, show: Show, tones: Tones): void {
  drawPalm(pen, show, tones);
  drawDigit(pen, pose.thumb, THUMB, show.nails, tones);
}

/** The other hand's fingers, wrapped round the near side of this one: what makes a clasp read as a handshake. */
export function drawWrapping(pen: Pen, tones: Tones): void {
  const bones: Bones = { lengths: [11, 9, 7], widths: [10, 8.6, 7.6, 6.2] };
  for (const [x, y] of [
    [36, -2],
    [34, 6.6],
    [30, 14.6],
  ] as const) {
    const finger: Digit = { base: [x, y], bends: [158, 8, 12] };
    // A thin pale rim first, so that black fingers stand out on a black hand.
    fillDigit(pen, joints(finger, bones), bones.widths, 0.9, tones.cut);
    drawDigit(pen, finger, bones, 0, tones);
  }
}

export type Cuff = 'shirt' | 'braid';

/** The sleeve, cut flat at the bottom of the drawing, with its cuff at the wrist. */
export function drawSleeve(pen: Pen, elbow: Spot, wrist: Spot, cuff: Cuff, { ink, cut, paper, mid }: Tones): void {
  const length = Math.hypot(wrist[0] - elbow[0], wrist[1] - elbow[1]) || 1;
  const ux = (wrist[0] - elbow[0]) / length;
  const uy = (wrist[1] - elbow[1]) / length;
  /** A spot `along` the arm from the elbow to the wrist and `across` it. */
  const at = (along: number, across: number): Spot => [
    elbow[0] + ux * length * along - uy * across,
    elbow[1] + uy * length * along + ux * across,
  ];
  shape(
    pen,
    [[elbow[0] - 18, 0], at(0.45, -17), at(1, -13.6), at(1, 13.6), at(0.45, 17), [elbow[0] + 18, 0]],
    ink,
    0.5,
  );
  sweeps(pen, cut, [
    [at(0.06, -11), at(0.36, -9), at(0.7, -10), 1.5],
    [at(0.12, 9), at(0.4, 12), at(0.68, 9), 1.2],
    [at(0.56, -12), at(0.62, -1), at(0.52, 9), 0.9],
  ]);
  sweeps(pen, mid, [[at(0.3, -2), at(0.45, 3), at(0.6, 2), 1]]);
  if (cuff === 'shirt') {
    shape(pen, [at(0.74, -14.8), at(0.97, -13.4), at(0.97, 13.4), at(0.74, 14.8)], paper, 0.3);
    line(pen, [at(0.74, -14.8), at(0.74, 14.8)], ink, 1.2);
    line(pen, [at(0.92, -13.4), at(0.92, 13.4)], ink, 0.8);
    dot(pen, ...at(0.83, -8), 2, ink);
    return;
  }
  shape(pen, [at(0.72, -15), at(0.98, -13.6), at(0.98, 13.6), at(0.72, 15)], ink, 0.3);
  line(pen, [at(0.76, -14.6), at(0.76, 14.6)], paper, 1.6);
  line(pen, [at(0.93, -13.6), at(0.93, 13.6)], paper, 1.6);
  for (const across of [-6, 3]) ring(pen, ...at(0.845, across), 2, 1, cut);
}
