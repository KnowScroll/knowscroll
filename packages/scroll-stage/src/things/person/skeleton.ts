import type { Spot } from '../../pen/marks.js';

/**
 * The body every person is drawn on. A pose is a handful of angles, so that two poses can be mixed and the limbs move from one to
 * the other while keeping their length. Angles are in degrees: 0 hangs straight down (the spine: stands straight up), positive
 * turns forward, the way the person faces.
 */
export type Limb = readonly [swing: number, bend: number];

export interface Pose {
  /** How far the spine leans forward. */
  readonly torso: number;
  /** How far the head tips forward from the spine: negative looks up. */
  readonly head: number;
  /** The arm on the reader's side and the far arm: swing from the shoulder, then the bend of the elbow forward. */
  readonly nearArm: Limb;
  readonly farArm: Limb;
  /** The legs: swing from the hip, then the bend of the knee backward. */
  readonly nearLeg: Limb;
  readonly farLeg: Limb;
  /** How far the lowest point of the body is above the ground. */
  readonly rise: number;
  readonly shift: number;
}

export const BONES = { thigh: 9.4, shin: 9.2, sole: 1.5, torso: 12, neck: 5.4, upper: 7, fore: 6.6 } as const;

export interface Arm {
  readonly root: Spot;
  readonly elbow: Spot;
  readonly hand: Spot;
  /** The direction of the forearm, in radians from straight down, positive forward. */
  readonly reach: number;
}

export interface Leg {
  readonly knee: Spot;
  readonly ankle: Spot;
  /** How the foot is turned, in radians clockwise from flat. */
  readonly foot: number;
}

export interface Joints {
  readonly hip: Spot;
  readonly shoulder: Spot;
  readonly head: Spot;
  /** Radians clockwise from upright, as the pen turns. */
  readonly spine: number;
  readonly face: number;
  readonly nearArm: Arm;
  readonly farArm: Arm;
  readonly nearLeg: Leg;
  readonly farLeg: Leg;
}

export const radians = (degrees: number): number => (degrees * Math.PI) / 180;

/** A step from a joint along a limb that hangs at this angle from straight down. */
export const hang = (from: Spot, angle: number, length: number): Spot => [
  from[0] + Math.sin(angle) * length,
  from[1] + Math.cos(angle) * length,
];
/** A step up a spine that leans by this angle. */
export const up = (from: Spot, angle: number, length: number): Spot => [
  from[0] + Math.sin(angle) * length,
  from[1] - Math.cos(angle) * length,
];

function solveLeg(hip: Spot, [swing, bend]: Limb): Leg {
  const thigh = radians(swing);
  const shin = thigh - radians(bend);
  const knee = hang(hip, thigh, BONES.thigh);
  const ankle = hang(knee, shin, BONES.shin);
  // A shin that trails behind lifts the heel; a leg that lies along the ground has its toes up.
  const foot = shin < -0.2 ? Math.min(1.2, -shin - 0.2) : shin > 1.1 ? -(shin - 1.1) * 2.2 : 0;
  return { knee, ankle, foot };
}

function solveArm(root: Spot, [swing, bend]: Limb): Arm {
  const upper = radians(swing);
  const reach = upper + radians(bend);
  const elbow = hang(root, upper, BONES.upper);
  return { root, elbow, hand: hang(elbow, reach, BONES.fore), reach };
}

const move = ([x, y]: Spot, dx: number, dy: number): Spot => [x + dx, y + dy];
const moveLeg = (leg: Leg, dx: number, dy: number): Leg => ({
  knee: move(leg.knee, dx, dy),
  ankle: move(leg.ankle, dx, dy),
  foot: leg.foot,
});

/** How far below the hip the body reaches: the ground is under whatever that is, a foot, a knee or a back. */
function depth(spine: number, legs: readonly Leg[]): number {
  const shoulderDrop = -Math.cos(spine) * BONES.torso + 3.2;
  return Math.max(3.2, shoulderDrop, ...legs.flatMap((leg) => [leg.ankle[1] + BONES.sole, leg.knee[1] + 1.9]));
}

/** Where every joint is. Without `seat` the person stands on the ground at 0; with it the hip is held there. */
export function solve(pose: Pose, seat?: Spot): Joints {
  const spine = radians(pose.torso);
  const legs = { near: solveLeg([0, 0], pose.nearLeg), far: solveLeg([0, 0], pose.farLeg) };
  const [dx, dy] = seat ?? [pose.shift, -depth(spine, [legs.near, legs.far]) - pose.rise];
  const hip: Spot = [dx, dy];
  const shoulder = up(hip, spine, BONES.torso);
  const root = up(hip, spine, BONES.torso - 1.6);
  return {
    hip,
    shoulder,
    head: up(shoulder, spine + radians(pose.head) * 0.45, BONES.neck),
    spine,
    face: spine + radians(pose.head),
    nearArm: solveArm(root, pose.nearArm),
    farArm: solveArm(root, pose.farArm),
    nearLeg: moveLeg(legs.near, dx, dy),
    farLeg: moveLeg(legs.far, dx, dy),
  };
}

/** Several poses mixed by their weights, which need not add up to one. */
export function blend(poses: readonly (readonly [Pose, number])[]): Pose {
  const total = poses.reduce((sum, [, weight]) => sum + weight, 0) || 1;
  const mean = (read: (pose: Pose) => number): number =>
    poses.reduce((sum, [pose, weight]) => sum + read(pose) * weight, 0) / total;
  const limb = (read: (pose: Pose) => Limb): Limb => [mean((pose) => read(pose)[0]), mean((pose) => read(pose)[1])];
  return {
    torso: mean((pose) => pose.torso),
    head: mean((pose) => pose.head),
    nearArm: limb((pose) => pose.nearArm),
    farArm: limb((pose) => pose.farArm),
    nearLeg: limb((pose) => pose.nearLeg),
    farLeg: limb((pose) => pose.farLeg),
    rise: mean((pose) => pose.rise),
    shift: mean((pose) => pose.shift),
  };
}
