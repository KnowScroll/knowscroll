import { cuts, type Spot } from '../../pen/marks.js';
import { mix } from '../../pen/numbers.js';
import type { Pen } from '../../pen/pen.js';
import type { Tones } from '../../pen/tones.js';
import type { Joints, Leg } from './skeleton.js';

/** A point of the upper body: `forward` of the spine and `height` above the hip, wherever the spine leans. */
export function onSpine({ hip, spine }: Joints, forward: number, height: number): Spot {
  return [
    hip[0] + forward * Math.cos(spine) + height * Math.sin(spine),
    hip[1] + forward * Math.sin(spine) - height * Math.cos(spine),
  ];
}

export interface OnLeg {
  readonly at: Spot;
  /** A step of length 1 across the leg, to the side the person faces. */
  readonly across: Spot;
}

/** A place along a leg: 0 is the hip, 1 the knee, 2 the ankle. */
export function onLeg(hip: Spot, leg: Leg, along: number): OnLeg {
  const [from, to] = along <= 1 ? [hip, leg.knee] : [leg.knee, leg.ankle];
  const share = along <= 1 ? along : along - 1;
  const dx = to[0] - from[0];
  const dy = to[1] - from[1];
  const length = Math.hypot(dx, dy) || 1;
  return { at: [mix(from[0], to[0], share), mix(from[1], to[1], share)], across: [dy / length, -dx / length] };
}

const beside = ({ at, across }: OnLeg, by: number): Spot => [at[0] + across[0] * by, at[1] + across[1] * by];
/** The control point that makes a quadratic from `from` to `to` pass through `through`. */
const bend = (from: Spot, through: Spot, to: Spot): Spot => [
  2 * through[0] - (from[0] + to[0]) / 2,
  2 * through[1] - (from[1] + to[1]) / 2,
];

export interface Hem {
  /** How far down it hangs, as a place along the legs. */
  readonly along: number;
  readonly flare: number;
  /** How far it drags behind on the ground. */
  readonly train: number;
  readonly waist: number;
  /** How far a long skirt is held out at the knees, as hoops and petticoats hold it. */
  readonly swell?: number;
}

export interface Skirt {
  readonly waistFront: Spot;
  readonly waistBack: Spot;
  readonly hemFront: Spot;
  readonly hemBack: Spot;
}

/**
 * The part of a coat or a dress below the waist. It is hung from the waist and thrown over wherever the legs are, so that the same
 * garment walks, sits and kneels.
 */
export function skirt(pen: Pen, joints: Joints, { along, flare, train, waist, swell = 0 }: Hem, colour: string): Skirt {
  const legs = [joints.nearLeg, joints.farLeg];
  const hems = legs.map((leg) => onLeg(joints.hip, leg, along));
  const facing: Spot = [
    hems.reduce((sum, hem) => sum + hem.across[0], 0) / 2,
    hems.reduce((sum, hem) => sum + hem.across[1], 0) / 2,
  ];
  const forwardness = ([x, y]: Spot): number => x * facing[0] + y * facing[1];
  const foremost = (spots: Spot[]): Spot => spots.sort((a, b) => forwardness(b) - forwardness(a))[0] ?? joints.hip;
  const rearmost = (spots: Spot[]): Spot => spots.sort((a, b) => forwardness(a) - forwardness(b))[0] ?? joints.hip;
  const hemFront = foremost(hems.map((hem) => beside(hem, flare)));
  const behind = rearmost(hems.map((hem) => beside(hem, -flare)));
  const hemBack: Spot = [behind[0] - train, behind[1] + train * 0.12];
  const waistFront = onSpine(joints, waist, 3.6);
  const waistBack = onSpine(joints, -waist, 3.6);
  const knees = legs.map((leg) => onLeg(joints.hip, leg, 1));
  const front =
    along > 1.2
      ? foremost(knees.map((knee) => beside(knee, 2.3 + flare * 0.12 + swell)))
      : beside(onLeg(joints.hip, joints.nearLeg, along * 0.5), flare * 0.5 + 2.6);
  const back =
    along > 1.2
      ? rearmost(knees.map((knee) => beside(knee, -(2.3 + flare * 0.12 + swell))))
      : onSpine(joints, -4.3, -2);
  pen.beginPath();
  pen.moveTo(...waistFront);
  pen.quadraticCurveTo(...bend(waistFront, front, hemFront), ...hemFront);
  pen.quadraticCurveTo((hemFront[0] + hemBack[0]) / 2, (hemFront[1] + hemBack[1]) / 2 + 1.3, ...hemBack);
  pen.quadraticCurveTo(...bend(hemBack, back, waistBack), ...waistBack);
  pen.closePath();
  pen.fill(colour);
  return { waistFront, waistBack, hemFront, hemBack };
}

/** Cuts that run down from the waist to the hem: the folds of the cloth. */
export function folds(
  pen: Pen,
  { waistFront, waistBack, hemFront, hemBack }: Skirt,
  shares: readonly number[],
  tones: Tones,
): void {
  cuts(
    pen,
    tones.cut,
    shares.map((share) => {
      const x = mix(waistBack[0], waistFront[0], share);
      const y = mix(waistBack[1], waistFront[1], share);
      const dx = mix(hemBack[0], hemFront[0], share) - x;
      const dy = mix(hemBack[1], hemFront[1], share) - y;
      return [x + dx * 0.3, y + dy * 0.3, Math.hypot(dx, dy) * 0.62, 0.4, Math.atan2(dy, dx)] as const;
    }),
  );
}
