/** A leg and what is on it: trousers, hose, stockings, wrappings, mail. */
import { dot, line, type Spot } from '../../pen/marks.js';
import { mix } from '../../pen/numbers.js';
import type { Pen } from '../../pen/pen.js';
import type { Tones } from '../../pen/tones.js';
import { edgeLight, foot, segment } from './limbs.js';
import { mail } from './old-coats.js';
import type { Joints, Leg } from './skeleton.js';
import type { Coat, Wardrobe } from './wardrobe.js';

const BARE_LEGGED: ReadonlySet<Coat> = new Set(['armour', 'girl-dress', 'robe', 'tunic', 'toga']);

type Widths = readonly [number, number, number];

const along = (from: Spot, to: Spot, share: number): Spot => [mix(from[0], to[0], share), mix(from[1], to[1], share)];

/** A short band round a limb, square to it. */
function band(pen: Pen, from: Spot, to: Spot, share: number, half: number, colour: string, width: number): void {
  const length = Math.hypot(to[0] - from[0], to[1] - from[1]) || 1;
  const nx = (-(to[1] - from[1]) / length) * half;
  const ny = ((to[0] - from[0]) / length) * half;
  const [x, y] = along(from, to, share);
  line(
    pen,
    [
      [x - nx, y - ny],
      [x + nx, y + ny],
    ],
    colour,
    width,
  );
}

/** Trousers a shade lighter than the coat, in their own black edge, and boots that come up the shin over them. */
function fieldTrousers(pen: Pen, { knee, ankle }: Leg, hip: Spot, tones: Tones): void {
  segment(pen, hip, knee, [4, 3.7, 2.8], tones.mid);
  segment(pen, knee, ankle, [2.8, 2.8, 2.1], tones.mid);
  segment(pen, along(knee, ankle, 0.5), ankle, [3.8, 3.7, 3.1], tones.ink);
  band(pen, knee, ankle, 0.5, 1.9, tones.cut, 0.45);
}

/** What tells a time below the knee. */
function dressShin(pen: Pen, leg: Leg, { coat }: Wardrobe, tones: Tones, near: boolean): void {
  const { knee, ankle } = leg;
  const pale = near ? tones.paper : tones.mid;
  // Breeches end under the knee with a band; below them a pale stocking shows the calf.
  if (coat === 'skirted') {
    segment(pen, along(knee, ankle, 0.14), ankle, [3, 2.9, 1.6], pale);
    band(pen, knee, ankle, 0.1, 2.3, tones.ink, 1.1);
    band(pen, knee, ankle, 0.14, 1.9, pale, 0.45);
  }
  // Strips of cloth wound round the shin.
  if (coat === 'hooded') for (const share of [0.36, 0.54, 0.72, 0.9]) band(pen, knee, ankle, share, 1.7, pale, 0.55);
  // Cloth wound from ankle to knee over the boot's top.
  if (coat === 'battledress') {
    segment(pen, along(knee, ankle, 0.42), ankle, [3.6, 3.4, 2.8], near ? tones.mid : tones.ink);
    for (const share of [0.55, 0.74]) band(pen, knee, ankle, share, 1.7, tones.ink, 0.5);
  }
}

export function drawLeg(pen: Pen, leg: Leg, wardrobe: Wardrobe, joints: Joints, tones: Tones, near: boolean): void {
  const sailor = wardrobe.coat === 'sailor';
  const bare = BARE_LEGGED.has(wardrobe.coat);
  const hose = wardrobe.coat === 'royal';
  const thigh: Widths = bare ? [4.8, 4.4, 3] : [5.3, 4.8, 3.6];
  const shin: Widths = sailor
    ? [3.6, 3.8, 4.8]
    : wardrobe.feet === 'boot'
      ? [3.6, 3.7, 3.2]
      : bare
        ? [3, 3.2, 1.9]
        : [3.5, 3.4, 2.5];
  segment(pen, joints.hip, leg.knee, thigh, tones.ink);
  segment(pen, leg.knee, leg.ankle, shin, tones.ink);
  if (hose) {
    // Pale silk inside the black line of the leg.
    segment(pen, joints.hip, leg.knee, [3.6, 3.2, 2.3], near ? tones.paper : tones.mid);
    segment(pen, leg.knee, leg.ankle, [2.3, 2.2, 1.4], near ? tones.paper : tones.mid);
  } else if (near) {
    edgeLight(pen, joints.hip, leg.knee, 1.9, tones.cut);
    edgeLight(pen, leg.knee, leg.ankle, 1.2, tones.cut);
  }
  if (wardrobe.coat === 'surcoat' && near) {
    mail(pen, joints.hip, leg.knee, tones);
    mail(pen, leg.knee, leg.ankle, tones);
  }
  if (wardrobe.coat === 'fieldcoat') fieldTrousers(pen, leg, joints.hip, tones);
  dressShin(pen, leg, wardrobe, tones, near);
  foot(pen, leg.ankle, leg.foot, wardrobe.feet, tones);
  if (wardrobe.feet === 'buckled') {
    pen.save();
    pen.translate(leg.ankle[0], leg.ankle[1]);
    pen.rotate(leg.foot);
    dot(pen, 1.9, -0.2, 0.55, tones.paper);
    pen.restore();
  }
}
