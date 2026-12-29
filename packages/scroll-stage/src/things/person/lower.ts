import { blob, cuts, dot, line, shape, type Spot } from '../../pen/marks.js';
import { clamp, mix } from '../../pen/numbers.js';
import type { Pen } from '../../pen/pen.js';
import type { Tones } from '../../pen/tones.js';
import { folds, onLeg, onSpine, skirt, type Hem, type Skirt } from './cloth.js';
import { PALE_COATS } from './coats.js';
import type { Joints } from './skeleton.js';
import type { Coat, Wardrobe } from './wardrobe.js';

/** Where each coat ends and how wide it falls. */
const HEMS: Readonly<Record<Coat, Hem>> = {
  jacket: { along: 0.34, flare: 2.9, train: 0, waist: 3.4 },
  tails: { along: 0.16, flare: 2.6, train: 0, waist: 3.3 },
  shirt: { along: 0.1, flare: 2.7, train: 0, waist: 3.2 },
  military: { along: 0.42, flare: 3.2, train: 0, waist: 3.1 },
  sailor: { along: 0.18, flare: 2.8, train: 0, waist: 3.1 },
  hoodie: { along: 0.24, flare: 3, train: 0, waist: 3.5 },
  smock: { along: 0.85, flare: 3.9, train: 0, waist: 3.6 },
  armour: { along: 0.7, flare: 3.4, train: 0, waist: 3.2 },
  greatcoat: { along: 1.45, flare: 3, train: 0, waist: 3.5 },
  labcoat: { along: 1.3, flare: 2.8, train: 0, waist: 3.4 },
  cape: { along: 0.5, flare: 3, train: 0, waist: 3.4 },
  dress: { along: 1.86, flare: 4.8, train: 0, waist: 2.3 },
  'girl-dress': { along: 1.15, flare: 4.4, train: 0, waist: 2.4 },
  bustle: { along: 1.92, flare: 5.2, train: 2.4, waist: 1.9 },
  crinoline: { along: 1.9, flare: 8.6, train: 0.6, waist: 1.5, swell: 4.4 },
  gown: { along: 1.95, flare: 6.4, train: 5.5, waist: 1.9 },
  habit: { along: 1.82, flare: 3.4, train: 0, waist: 3.4 },
  royal: { along: 0.7, flare: 4, train: 0, waist: 3.8 },
  sweater: { along: 0.1, flare: 2.7, train: 0, waist: 3.4 },
  jumper: { along: 0.08, flare: 2.7, train: 0, waist: 2.6 },
  robe: { along: 1.6, flare: 3.6, train: 0, waist: 3.2 },
  frockcoat: { along: 0.9, flare: 3, train: 0, waist: 3.4 },
  tunic: { along: 0.78, flare: 3.1, train: 0, waist: 3.2 },
  toga: { along: 1.8, flare: 3.8, train: 0, waist: 3.5 },
  surcoat: { along: 0.95, flare: 3.3, train: 0, waist: 3.2 },
  gambeson: { along: 0.72, flare: 3.3, train: 0, waist: 3.4 },
  // To the hips, no further: the lighter trousers below it are half of what says this soldier.
  fieldcoat: { along: 0.46, flare: 3.1, train: 0, waist: 3 },
  tee: { along: 0.04, flare: 2.6, train: 0, waist: 3.1 },
  // Stiff skirts that stand out behind, to the knee.
  skirted: { along: 0.95, flare: 4.6, train: 2.2, waist: 2.9 },
  bodice: { along: 1.84, flare: 7.8, train: 1.2, waist: 1.8 },
  hooded: { along: 0.72, flare: 3, train: 0, waist: 3 },
  kirtle: { along: 1.92, flare: 4, train: 0.8, waist: 2.2 },
  battledress: { along: 0.36, flare: 3, train: 0, waist: 3.3 },
};

/** A white thing with a black edge: an apron, a coat of the laboratory. */
function outlined(pen: Pen, tones: Tones): void {
  pen.fill(tones.paper);
  pen.stroke(tones.ink, 0.9);
}

/** The trim along a hem: ermine for a king, a band of braid for a queen. */
function trim(pen: Pen, { hemFront, hemBack }: Skirt, coat: Coat, tones: Tones): void {
  // The trim follows the sag of the hem itself.
  const at = (share: number, rise: number): Spot => [
    mix(hemBack[0], hemFront[0], share),
    mix(hemBack[1], hemFront[1], share) - rise + 2.6 * share * (1 - share),
  ];
  // A band only reads while the hem lies level; thrown over a knee it would be a stripe through the air. A queen's lies
  // along the ground, a king's hangs at the knee.
  const askew = coat === 'royal' ? Math.abs(hemFront[1] - hemBack[1]) : -Math.min(hemFront[1], hemBack[1]);
  const flat = clamp(1 - (askew - 4) / 4);
  if (flat <= 0) return;
  pen.save();
  pen.fade(flat);
  if (coat === 'royal') {
    line(pen, [at(0.08, 1.8), at(0.5, 1.8), at(0.92, 1.8)], tones.paper, 1.9);
    for (const share of [0.18, 0.34, 0.5, 0.66, 0.82]) dot(pen, ...at(share, 1.8), 0.36, tones.ink);
  }
  // Two flounces round the bell of the skirt.
  if (coat === 'crinoline')
    for (const rise of [2.4, 6])
      line(pen, [at(0.07, rise), at(0.5, rise), at(0.93, rise)], tones.cut, 0.55, [2.2, 0.7]);
  if (coat === 'gown') {
    line(pen, [at(0.06, 2.2), at(0.5, 2.2), at(0.94, 2.2)], tones.paper, 0.8);
    line(pen, [at(0.08, 4), at(0.5, 4), at(0.92, 4)], tones.cut, 0.45, [1.2, 1.4]);
  }
  pen.restore();
}

function coatTails(pen: Pen, joints: Joints, tones: Tones): void {
  const knee = onLeg(joints.hip, joints.farLeg, 1).at;
  const back = onSpine(joints, -3.3, 3.6);
  const tip: Spot = [Math.min(knee[0], back[0]) - 3.4, Math.min(0, mix(back[1], knee[1], 1.02))];
  shape(
    pen,
    [onSpine(joints, 0.5, 2), back, tip, [tip[0] + 3, Math.min(0, mix(back[1], knee[1], 0.96))]],
    tones.ink,
    0.2,
  );
  const dx = tip[0] - back[0];
  const dy = tip[1] - back[1];
  cuts(pen, tones.cut, [[back[0] + dx * 0.15, back[1] + dy * 0.15, Math.hypot(dx, dy) * 0.6, 0.4, Math.atan2(dy, dx)]]);
}

function apron(pen: Pen, joints: Joints, tones: Tones): void {
  const low = onLeg(joints.hip, joints.nearLeg, 1.35);
  const waist = onSpine(joints, 2.9, 3.6);
  const inner = onSpine(joints, -0.4, 3.4);
  pen.beginPath();
  pen.moveTo(...inner);
  pen.lineTo(...waist);
  pen.quadraticCurveTo(
    waist[0] + 2.4,
    mix(waist[1], low.at[1], 0.5),
    low.at[0] + low.across[0] * 3.6,
    low.at[1] + low.across[1] * 3.6,
  );
  pen.lineTo(low.at[0] - low.across[0] * 0.8, low.at[1] - low.across[1] * 0.8);
  pen.closePath();
  outlined(pen, tones);
  cuts(pen, tones.mid, [[inner[0] + 0.8, inner[1] + 3, Math.abs(low.at[1] - inner[1]) * 0.7, 0.28, 1.5]]);
}

/** A sheathed sword hung at the hip, its point trailing behind. */
function sword(pen: Pen, joints: Joints, tones: Tones): void {
  const hilt = onSpine(joints, 1.4, 3.4);
  const tip: Spot = [hilt[0] - 11, hilt[1] + 10.4];
  line(pen, [hilt, tip], tones.ink, 1.5);
  line(
    pen,
    [
      [hilt[0] - 1, hilt[1] - 1.4],
      [hilt[0] + 1.2, hilt[1] + 1.2],
    ],
    tones.ink,
    1,
  );
  line(pen, [hilt, [hilt[0] + 2.6, hilt[1] - 2.2]], tones.ink, 1);
  cuts(pen, tones.cut, [[hilt[0] - 2, hilt[1] + 1.4, 10, 0.3, 2.38]]);
  dot(pen, hilt[0] + 2.8, hilt[1] - 2.4, 0.9, tones.ink);
}

/** A pale skirt has a black edge and its folds in grey; a toga has many, swinging across. */
function paleFolds(pen: Pen, cloth: Skirt, coat: Coat, tones: Tones): void {
  pen.stroke(tones.ink, 0.9);
  const { waistFront, waistBack, hemFront, hemBack } = cloth;
  const long = Math.abs(hemFront[1] - waistFront[1]);
  cuts(pen, tones.mid, [[waistFront[0] - 1, waistFront[1], long * 0.9, 0.34, 1.5]]);
  if (coat !== 'toga') return;
  for (const [from, to] of [
    [0.05, 0.6],
    [0.45, 0.95],
  ] as const) {
    const start: Spot = [mix(waistBack[0], waistFront[0], from), mix(waistBack[1], waistFront[1], from)];
    const end: Spot = [mix(hemBack[0], hemFront[0], to), mix(hemBack[1], hemFront[1], to) - 1];
    pen.beginPath();
    pen.moveTo(...start);
    pen.quadraticCurveTo(start[0] + 1, mix(start[1], end[1], 0.7), ...end);
    pen.stroke(tones.ink, 0.6);
  }
}

/** Everything that hangs below the waist. */
export function drawLower(pen: Pen, joints: Joints, wardrobe: Wardrobe, tones: Tones): void {
  const { coat } = wardrobe;
  if (coat === 'tails') coatTails(pen, joints, tones);
  if (coat === 'bustle') {
    const [x, y] = onSpine(joints, -3.4, 0.6);
    blob(
      pen,
      [
        [x + 3, y - 4],
        [x - 3.6, y - 1.6],
        [x - 4.4, y + 3],
        [x - 0.6, y + 6],
        [x + 3, y + 4],
      ],
      tones.ink,
    );
    // Its pleats would cut into the ground on a lady who lies down.
    if (Math.abs(joints.spine) < 0.9)
      cuts(pen, tones.cut, [
        [x - 3, y - 0.4, 5, 0.4, 0.7],
        [x - 3.8, y + 2.4, 4, 0.3, 0.75],
      ]);
  }
  const hem = HEMS[coat];
  const pale = PALE_COATS.has(coat);
  const cloth = skirt(pen, joints, hem, pale ? tones.paper : tones.ink);
  if (pale) paleFolds(pen, cloth, coat, tones);
  else if (coat === 'armour') folds(pen, cloth, [0.14, 0.34, 0.54, 0.74, 0.92], tones);
  else if (hem.along > 1) folds(pen, cloth, [0.24, 0.5, 0.82], tones);
  else folds(pen, cloth, [0.35], tones);
  trim(pen, cloth, coat, tones);
  if (wardrobe.extras.includes('apron')) apron(pen, joints, tones);
  if (wardrobe.extras.includes('sword')) sword(pen, joints, tones);
}
