import type { Spot } from '../../pen/marks.js';
import { mix } from '../../pen/numbers.js';

/**
 * A finger in the hand's own frame, where x runs from the wrist to the knuckles and the thumb is toward minus y: where it
 * starts, and how far each of its three bones turns from the one before, in degrees.
 */
export interface Digit {
  readonly base: Spot;
  readonly bends: readonly [number, number, number];
}

export interface HandPose {
  readonly elbow: Spot;
  readonly wrist: Spot;
  /** Which way the hand points, in degrees; -90 is straight up. */
  readonly axis: number;
  /** Index, middle, ring and little finger. */
  readonly fingers: readonly [Digit, Digit, Digit, Digit];
  readonly thumb: Digit;
}

const KNUCKLES: readonly [Spot, Spot, Spot, Spot] = [
  [27, -11.5],
  [30, -2.6],
  [28.6, 6.2],
  [24, 13.6],
];

const fingers = (
  ...bends: readonly [Digit['bends'], Digit['bends'], Digit['bends'], Digit['bends']]
): HandPose['fingers'] => [
  { base: KNUCKLES[0], bends: bends[0] },
  { base: KNUCKLES[1], bends: bends[1] },
  { base: KNUCKLES[2], bends: bends[2] },
  { base: KNUCKLES[3], bends: bends[3] },
];

/** The last three fingers folded into the palm, their knuckles drawn in so that together they make a neat fist. */
const fist = (index: Digit): HandPose['fingers'] => [
  index,
  { base: [27, -1.6], bends: [16, 116, 80] },
  { base: [25, 5.4], bends: [22, 116, 80] },
  { base: [20.6, 9.6], bends: [28, 112, 78] },
];

export const HAND_POSES = {
  open: {
    elbow: [0, 0],
    wrist: [3, -40],
    axis: -91,
    fingers: fingers([-10, 1, 1], [-2, 1, 1], [7, 1, 2], [18, 2, 3]),
    thumb: { base: [8, -10], bends: [-52, 16, 12] },
  },
  holding: {
    elbow: [-30, 0],
    wrist: [-22, -50],
    axis: -24,
    fingers: fist({ base: KNUCKLES[0], bends: [-22, 30, 50] }),
    thumb: { base: [9, 6], bends: [6, -26, -30] },
  },
  pointing: {
    elbow: [-32, 0],
    wrist: [-27, -52],
    axis: -3,
    fingers: fist({ base: KNUCKLES[0], bends: [0, 1, 1] }),
    thumb: { base: [8, -9], bends: [-16, 30, 26] },
  },
  shaking: {
    elbow: [-36, 0],
    wrist: [-33, -55],
    axis: 9,
    // Round the far side of the other hand, where only the first finger's end can be seen.
    fingers: fist({ base: KNUCKLES[0], bends: [8, 24, 44] }),
    thumb: { base: [12, -11], bends: [-52, 28, 44] },
  },
} as const satisfies Readonly<Record<string, HandPose>>;

type Weighted = readonly (readonly [pose: HandPose, weight: number])[];

/** The pose between several, each counted by its weight. */
export function blendHands(weighted: Weighted): HandPose {
  const used = weighted.filter(([, weight]) => weight > 0);
  if (used.length === 0) return HAND_POSES.open;
  let total = 0;
  let pose = used[0]![0];
  for (const [next, weight] of used) {
    total += weight;
    pose = between(pose, next, weight / total);
  }
  return pose;
}

const spotBetween = (a: Spot, b: Spot, share: number): Spot => [mix(a[0], b[0], share), mix(a[1], b[1], share)];

const digitBetween = (a: Digit, b: Digit, share: number): Digit => ({
  base: spotBetween(a.base, b.base, share),
  bends: [mix(a.bends[0], b.bends[0], share), mix(a.bends[1], b.bends[1], share), mix(a.bends[2], b.bends[2], share)],
});

function between(a: HandPose, b: HandPose, share: number): HandPose {
  return {
    elbow: spotBetween(a.elbow, b.elbow, share),
    wrist: spotBetween(a.wrist, b.wrist, share),
    axis: mix(a.axis, b.axis, share),
    fingers: [
      digitBetween(a.fingers[0], b.fingers[0], share),
      digitBetween(a.fingers[1], b.fingers[1], share),
      digitBetween(a.fingers[2], b.fingers[2], share),
      digitBetween(a.fingers[3], b.fingers[3], share),
    ],
    thumb: digitBetween(a.thumb, b.thumb, share),
  };
}
