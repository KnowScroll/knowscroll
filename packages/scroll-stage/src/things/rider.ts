import type { Spot } from '../pen/marks.js';
import { cuts, dot, line, shape } from '../pen/marks.js';
import type { Pen } from '../pen/pen.js';
import type { Tones } from '../pen/tones.js';
import { drawHorse, horseLift, type Gait } from './horse.js';
import type { DrawThing } from './look.js';
import { caparison, cavalrySpear, HORSEMAN, KNIGHT, lance, shortCloak } from './rider-old.js';
import { drawShield } from './person/index.js';
import {
  blend,
  drawFigure,
  hatPlace,
  solve,
  STANDING,
  wardrobeOf,
  type Joints,
  type Pose,
  type Wardrobe,
} from './person/index.js';

interface RiderKind {
  readonly wardrobe: Wardrobe;
  /** The near arm while the horse stands, and while it runs. */
  readonly waiting: Pose['nearArm'];
  readonly riding: Pose['nearArm'];
  /** What is in that hand. */
  readonly thing: (pen: Pen, joints: Joints, tones: Tones, running: number) => void;
  /** Stirrups came to Europe after antiquity: a rider of that time lets his legs hang. */
  readonly noStirrups?: true;
}

function pistol(pen: Pen, { nearArm: { hand, reach } }: Joints, tones: Tones): void {
  pen.save();
  pen.translate(...hand);
  pen.rotate(Math.PI / 2 - reach);
  line(
    pen,
    [
      [0, -0.6],
      [7.4, -1],
    ],
    tones.ink,
    1.7,
  );
  line(
    pen,
    [
      [0.4, -0.4],
      [-1.2, 3],
    ],
    tones.ink,
    1.9,
  );
  cuts(pen, tones.cut, [[1.4, -1.4, 5.4, 0.3]]);
  pen.restore();
}

/** A curved blade: held upright at rest, and along the line of the arm in a charge. */
function sabre(pen: Pen, { nearArm: { hand } }: Joints, tones: Tones, running: number): void {
  pen.save();
  pen.translate(...hand);
  pen.rotate(0.15 + running * 0.95);
  pen.beginPath();
  pen.moveTo(-0.9, -0.6);
  pen.quadraticCurveTo(-1.6, -13, 3.6, -23);
  pen.quadraticCurveTo(1.6, -12, 1, -0.6);
  pen.closePath();
  pen.fill(tones.ink);
  line(
    pen,
    [
      [-2.2, -0.6],
      [2.4, -0.6],
      [2.6, 2],
    ],
    tones.ink,
    1.1,
  );
  cuts(pen, tones.paper, [[0, -4, 15, 0.3, -1.42]]);
  pen.restore();
}

/** A letter held high, with its seal. */
function letter(pen: Pen, { nearArm: { hand } }: Joints, tones: Tones): void {
  const [x, y] = hand;
  const corners: readonly Spot[] = [
    [x - 1.6, y - 6],
    [x + 6.4, y - 7.4],
    [x + 7.4, y - 1.8],
    [x - 0.6, y - 0.4],
  ];
  shape(pen, corners, tones.paper, 0);
  line(pen, [...corners, corners[0]!], tones.ink, 0.7);
  line(pen, [corners[0]!, [x + 3, y - 3], corners[1]!], tones.ink, 0.55);
  dot(pen, x + 3, y - 3, 1, tones.ink);
}

function sceptre(pen: Pen, { nearArm: { hand } }: Joints, tones: Tones): void {
  const [x, y] = hand;
  line(
    pen,
    [
      [x - 1, y + 4],
      [x + 1.6, y - 11],
    ],
    tones.ink,
    1.2,
  );
  dot(pen, x + 2, y - 12.6, 2.2, tones.ink);
  cuts(pen, tones.paper, [[x + 0.3, y - 13, 3.4, 0.4, 0.15]]);
}

const robberCoat: Wardrobe = { ...wardrobeOf('traveller'), hat: 'tricorn', held: 'nothing', extras: ['mask'] };

const RIDERS: Readonly<Record<string, RiderKind>> = {
  robber: { wardrobe: robberCoat, waiting: [88, 6], riding: [66, 40], thing: pistol },
  soldier: {
    wardrobe: { ...wardrobeOf('soldier'), held: 'nothing' },
    waiting: [34, 92],
    riding: [112, 14],
    thing: sabre,
  },
  // The same trooper a generation later: the cap and the dark coat, and still the sabre.
  'soldier-1800s': {
    wardrobe: { ...wardrobeOf('soldier-1800s'), held: 'nothing' },
    waiting: [34, 92],
    riding: [112, 14],
    thing: sabre,
  },
  messenger: {
    wardrobe: { ...wardrobeOf('man'), hat: 'cap', feet: 'boot', extras: ['satchel'] },
    waiting: [96, 52],
    riding: [128, 30],
    thing: letter,
  },
  king: { wardrobe: { ...wardrobeOf('king'), held: 'nothing' }, waiting: [42, 70], riding: [70, 40], thing: sceptre },
  'ancient-soldier': {
    wardrobe: HORSEMAN,
    waiting: [40, 66],
    // Over the shoulder, ready to be thrown.
    riding: [132, 34],
    thing: cavalrySpear,
    noStirrups: true,
  },
  knight: { wardrobe: KNIGHT, waiting: [40, 66], riding: [44, 50], thing: lance },
};

const ASTRIDE: Pose = { ...STANDING, torso: 3, nearLeg: [42, 54], farLeg: [30, 40], farArm: [38, 52] };
const HANGING: Pick<Pose, 'nearLeg' | 'farLeg'> = { nearLeg: [26, 30], farLeg: [18, 24] };

const SCALE = 1.14;

/** A light down the front of the near leg: black leg on black horse would vanish. */
function lightLeg(pen: Pen, { hip, nearLeg: { knee, ankle } }: Joints, tones: Tones): void {
  line(
    pen,
    [
      [hip[0] + 2.4, hip[1] - 0.6],
      [knee[0] + 2.2, knee[1] - 0.8],
      [ankle[0] + 2, ankle[1] - 1.4],
      [ankle[0] + 4.6, ankle[1] + 0.2],
    ],
    tones.cut,
    0.7,
  );
}

/** The stirrup the near foot rests in. */
function drawStirrup(pen: Pen, { nearLeg: { ankle } }: Joints, tones: Tones): void {
  line(
    pen,
    [
      [ankle[0] - 2.4, ankle[1] + 2.6],
      [ankle[0] + 4.8, ankle[1] + 2.6],
    ],
    tones.cut,
    0.9,
  );
  line(
    pen,
    [
      [ankle[0] - 1.8, ankle[1] + 2.4],
      [ankle[0] - 2.6, ankle[1] - 3.4],
    ],
    tones.cut,
    0.5,
  );
}

export const rider: DrawThing = (pen, look) => {
  const kind = RIDERS[look.look] ?? RIDERS.robber!;
  const running = look.is('running');
  const phase = look.moving > 0 ? look.travelled * 0.11 : 1.25;
  const gait: Gait = { kind: 'gallop', phase, go: running, nod: Math.sin(look.time * 0.9) * 1.1 * (1 - running) };
  const astride = kind.noStirrups === true ? { ...ASTRIDE, ...HANGING } : ASTRIDE;
  const seated = (arm: Pose['nearArm'], lean: number): Pose => ({ ...astride, torso: lean, nearArm: arm });
  const pose = blend([
    [seated(kind.waiting, 0), 1 - running],
    // Low over the neck, rising and falling with the stride.
    [{ ...seated(kind.riding, 24 + Math.sin(phase + 0.8) * 4), head: -16 }, running],
  ]);
  const joints = solve(pose, [-2, -43.5 + horseLift(gait)]);
  pen.save();
  pen.scale(SCALE);
  drawHorse(pen, { gait, tones: look.tones, tack: 'saddle' });
  if (look.look === 'knight') {
    pen.save();
    pen.translate(0, horseLift(gait));
    caparison(pen, look.tones, running, look.time);
    pen.restore();
  }
  if (look.look === 'ancient-soldier') shortCloak(pen, joints, look.tones, running, look.time);
  drawFigure(
    pen,
    {
      joints,
      wardrobe: kind.wardrobe,
      tones: look.tones,
      wind: running,
      time: look.time,
      hat: hatPlace(joints, kind.wardrobe, () => 0),
      point: 0,
      spread: 0,
    },
    { inHand: (sheet) => kind.thing(sheet, joints, look.tones, running) },
  );
  lightLeg(pen, joints, look.tones);
  if (kind.noStirrups !== true) drawStirrup(pen, joints, look.tones);
  if (look.look === 'knight') drawShield(pen, joints, 'heater', look.tones);
  // The rein, from the far hand down to the bit.
  const [x, y] = joints.farArm.hand;
  pen.beginPath();
  pen.moveTo(x, y);
  pen.quadraticCurveTo((x + 36) / 2, y + 7, 36.5, -45 + gait.nod + horseLift(gait));
  pen.stroke(look.tones.cut, 0.6);
  pen.restore();
};
