import { blob, cuts, dot, line, shape, type Spot } from '../../pen/marks.js';
import { mix } from '../../pen/numbers.js';
import type { Pen } from '../../pen/pen.js';
import type { Tones } from '../../pen/tones.js';
import { onSpine } from './cloth.js';
import { drawHead, drawWornHat, type HatPlace } from './head.js';
import { drawLeg } from './legs.js';
import { edgeLight, hand, segment } from './limbs.js';
import { drape, mail } from './old-coats.js';
import { drawShield } from './shields.js';
import { drawLower } from './lower.js';
import type { Arm, Joints } from './skeleton.js';
import { drawTrunk } from './upper.js';
import type { Coat, Wardrobe } from './wardrobe.js';

export interface Figure {
  readonly joints: Joints;
  readonly wardrobe: Wardrobe;
  readonly tones: Tones;
  /** How much the air pulls at a loose cloak: 0 to 1. */
  readonly wind: number;
  readonly time: number;
  readonly hat: HatPlace;
  /** How far the first finger of the near hand is stretched out, and how far the hand is spread. */
  readonly point: number;
  readonly spread: number;
}

/** Things drawn between the parts of a person. */
export interface Layers {
  readonly behind?: (pen: Pen) => void;
  /** On the body, under the head: a load on the back. */
  readonly onBody?: (pen: Pen) => void;
  /** Over the body, under the near arm: what the hands are busy with. */
  readonly inHand?: (pen: Pen) => void;
}

const mixed = (from: Spot, to: Spot, share: number): Spot => [mix(from[0], to[0], share), mix(from[1], to[1], share)];

const SHORT_SLEEVED: ReadonlySet<Coat> = new Set(['shirt', 'armour', 'robe', 'tunic', 'toga', 'tee', 'bodice']);
const WIDE_SLEEVED: ReadonlySet<Coat> = new Set(['habit', 'royal', 'gown']);
/** What has something hanging from the shoulders behind it. */
const CLOAKED: ReadonlySet<Coat> = new Set(['cape', 'royal', 'robe']);

/** A ruffle of linen round an arm: a short flaring band, wider at its far end. */
function band(pen: Pen, from: Spot, to: Spot, half: number, colour: string): void {
  const length = Math.hypot(to[0] - from[0], to[1] - from[1]) || 1;
  const nx = (-(to[1] - from[1]) / length) * half;
  const ny = ((to[0] - from[0]) / length) * half;
  shape(
    pen,
    [
      [from[0] + nx * 0.6, from[1] + ny * 0.6],
      [to[0] + nx, to[1] + ny],
      [to[0] - nx, to[1] - ny],
      [from[0] - nx * 0.6, from[1] - ny * 0.6],
    ],
    colour,
    0,
  );
}

/** The great turned-back cuff of an old coat, with lace at the wrist. */
function cuff(pen: Pen, { elbow, hand }: Arm, tones: Tones): void {
  segment(pen, mixed(elbow, hand, 0.34), mixed(elbow, hand, 0.74), [3.6, 4.4, 5], tones.ink);
  line(pen, [mixed(elbow, hand, 0.4), mixed(elbow, hand, 0.52)], tones.paper, 0.5);
  band(pen, mixed(elbow, hand, 0.82), mixed(elbow, hand, 0.92), 1.8, tones.paper);
}

function frill(pen: Pen, { elbow, hand }: Arm, tones: Tones): void {
  band(pen, mixed(elbow, hand, 0.04), mixed(elbow, hand, 0.18), 2.1, tones.paper);
}

/** The great full upper sleeve of about 1830, gathered in above the elbow. */
function puff(pen: Pen, { root, elbow }: Arm, tones: Tones, near: boolean): void {
  segment(pen, root, mixed(root, elbow, 0.86), [3.6, 6.8, 2.8], tones.ink);
  if (near) edgeLight(pen, root, mixed(root, elbow, 0.86), 2.7, tones.cut);
}

/** A toga hangs over the near arm and a knight's arm is in mail: both are drawn on top of the arm. */
function dressArm(pen: Pen, arm: Arm, { wardrobe, tones }: Figure): void {
  if (wardrobe.coat === 'toga') drape(pen, arm.elbow, arm.hand, tones);
  if (wardrobe.coat === 'skirted') cuff(pen, arm, tones);
  // A frill at the elbow, the forearm bare below it.
  if (wardrobe.coat === 'bodice') frill(pen, arm, tones);
  // The short sleeve of a shirt of today.
  if (wardrobe.coat === 'tee') segment(pen, arm.root, mixed(arm.root, arm.elbow, 0.62), [4.2, 3.8, 3.4], tones.paper);
  if (wardrobe.coat !== 'surcoat') return;
  mail(pen, arm.root, arm.elbow, tones);
  mail(pen, arm.elbow, arm.hand, tones);
}

function drawCloak(pen: Pen, { joints, wardrobe, tones, wind, time }: Figure): void {
  const flutter = Math.sin(time * 9) * 2 * wind;
  const [nx, ny] = onSpine(joints, -1.2, 12);
  const [bx, by] = onSpine(joints, -4.6, 0);
  // It lies on the ground when its wearer does, and never goes through it.
  const end: Spot = [bx - 2 - wind * 13, Math.min(-1.8, by + 8 - wind * 10 + flutter)];
  blob(
    pen,
    [
      onSpine(joints, 2.6, 11),
      [nx, ny - 1.4],
      [nx - 5 - wind * 6, ny + 6 - flutter * 0.4],
      [end[0] - 1.4, end[1] - 1],
      [end[0] + 3.6, Math.min(0, end[1] + 2.4 + wind * 6)],
      [bx + 2.4, Math.min(0, by + 4 - wind * 3)],
      onSpine(joints, 1.4, 4),
    ],
    tones.ink,
  );
  // A mantle is edged with ermine.
  if (wardrobe.coat === 'royal') {
    const hem: Spot = [bx + 1.6, Math.min(-1, by + 3.6 - wind * 3)];
    line(pen, [[end[0] + 0.6, end[1] - 0.4], hem], tones.paper, 1.7);
    for (const share of [0.2, 0.45, 0.7])
      dot(pen, mix(end[0], hem[0], share), mix(end[1], hem[1], share), 0.34, tones.ink);
  }
  const fall = Math.atan2(end[1] - ny, end[0] - nx);
  const length = Math.hypot(end[0] - nx, end[1] - ny);
  cuts(pen, tones.cut, [
    [nx - 1.6, ny + 2.4, length * 0.62, 0.45, fall + 0.03],
    [nx - 3.4, ny + 3.4, length * 0.46, 0.35, fall - 0.08],
  ]);
}

function drawArm(pen: Pen, arm: Arm, figure: Figure, near: boolean): void {
  const { wardrobe, tones } = figure;
  const coat = wardrobe.coat;
  const pale = coat === 'labcoat';
  const colour = pale ? tones.paper : tones.ink;
  if (pale) {
    segment(pen, arm.root, arm.elbow, [4.8, 4.2, 3.9], tones.ink);
    segment(pen, arm.elbow, arm.hand, [3.9, 3.5, 3], tones.ink);
  }
  segment(pen, arm.root, arm.elbow, [3.9, 3.4, 3], colour);
  const bare = SHORT_SLEEVED.has(coat);
  const cuff: readonly [number, number, number] = WIDE_SLEEVED.has(coat)
    ? [3, 4, 4.8]
    : bare
      ? [2.7, 2.8, 1.8]
      : [3, 2.8, 2.3];
  segment(pen, arm.elbow, arm.hand, cuff, colour);
  if (coat === 'crinoline') puff(pen, arm, tones, near);
  if (near && !pale) {
    edgeLight(pen, arm.root, arm.elbow, 1.55, tones.cut);
    edgeLight(pen, arm.elbow, arm.hand, 1.05, tones.cut);
  }
  // A rolled sleeve ends at the elbow; a cuff ends at the wrist.
  const at = bare ? 0.04 : 0.76;
  const dx = arm.hand[0] - arm.elbow[0];
  const dy = arm.hand[1] - arm.elbow[1];
  const length = Math.hypot(dx, dy) || 1;
  const x = arm.elbow[0] + dx * at;
  const y = arm.elbow[1] + dy * at;
  const half = WIDE_SLEEVED.has(coat) ? 2 : 1.25;
  if (near && !pale)
    line(
      pen,
      [
        [x - (dy / length) * half, y + (dx / length) * half],
        [x + (dy / length) * half, y - (dx / length) * half],
      ],
      tones.cut,
      bare ? 0.9 : 0.45,
    );
  hand(pen, arm.hand, arm.reach, tones, near ? figure.point : 0, near ? figure.spread : 0);
}

/** One person, from the far side to the near side. */
export function drawFigure(pen: Pen, figure: Figure, layers: Layers = {}): void {
  const { joints, wardrobe, tones } = figure;
  layers.behind?.(pen);
  if (CLOAKED.has(wardrobe.coat)) drawCloak(pen, figure);
  drawArm(pen, joints.farArm, figure, false);
  drawLeg(pen, joints.farLeg, wardrobe, joints, tones, false);
  drawLeg(pen, joints.nearLeg, wardrobe, joints, tones, true);
  drawLower(pen, joints, wardrobe, tones);
  segment(pen, onSpine(joints, 0, 11), joints.head, [4.4, 3.8, 3.8], tones.ink);
  pen.save();
  pen.translate(joints.hip[0], joints.hip[1]);
  pen.rotate(joints.spine);
  drawTrunk(pen, wardrobe, tones);
  pen.restore();
  layers.onBody?.(pen);
  drawHead(pen, { at: joints.head, turn: joints.face, wardrobe, tones, hat: figure.hat });
  if (!figure.hat.off) drawWornHat(pen, wardrobe, figure.hat, tones);
  for (const shield of ['scutum', 'heater'] as const)
    if (wardrobe.extras.includes(shield)) drawShield(pen, joints, shield, tones);
  layers.inHand?.(pen);
  drawArm(pen, joints.nearArm, figure, true);
  dressArm(pen, joints.nearArm, figure);
  // A hat that has left the head lies, flies or is held in front of everything.
  if (figure.hat.off) drawWornHat(pen, wardrobe, figure.hat, tones);
}
