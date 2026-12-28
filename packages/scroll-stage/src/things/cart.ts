import { blob, box, cuts, line, shape } from '../pen/marks.js';
import type { Pen } from '../pen/pen.js';
import type { Tones } from '../pen/tones.js';
import { drawHorse, type Gait } from './horse.js';
import type { DrawThing, Look } from './look.js';
import { blend, drawFigure, hatPlace, solve, STANDING, wardrobeOf, type Pose } from './person/index.js';
import { drawWheel } from './wheel.js';

/** The plank bed with its rail on posts, and the shaft that reaches to the horse. */
function drawBed(pen: Pen, { ink, cut }: Tones): void {
  line(
    pen,
    [
      [-28, -23],
      [44, -31],
    ],
    ink,
    2.2,
  );
  shape(
    pen,
    [
      [-63, -30],
      [-13, -30],
      [-11, -21],
      [-61, -21],
    ],
    ink,
    0.4,
    9,
  );
  for (const x of [-62, -50, -38, -26, -15]) box(pen, x, -39, 2.2, 10, ink, 0.2);
  box(pen, -64, -39.6, 52, 2.2, ink, 0.3);
  cuts(pen, cut, [
    [-60, -27.4, 20, 0.45, 0.01],
    [-36, -26.8, 22, 0.4, -0.01],
    [-57, -23.6, 30, 0.35],
    [-24, -23.8, 10, 0.35],
    [-61, -39, 24, 0.3],
    [-34, -39, 16, 0.3],
  ]);
}

/** A tied sack, its creases falling from the neck. */
function sack(pen: Pen, x: number, y: number, lean: number, { ink, cut }: Tones): void {
  pen.save();
  pen.translate(x, y);
  pen.rotate(lean);
  blob(
    pen,
    [
      [-7, 0],
      [-7.6, -8],
      [-4, -13],
      [-1.4, -13.6],
      [1.8, -13.6],
      [5, -12],
      [7.8, -6],
      [6.6, 0],
    ],
    ink,
  );
  shape(
    pen,
    [
      [-1.6, -13],
      [-3.4, -17.4],
      [0.2, -16],
      [3.4, -17.6],
      [1.8, -13],
    ],
    ink,
    0.2,
  );
  cuts(pen, cut, [
    [-2.6, -13.2, 5.4, 0.45, 0.02],
    [-2.4, -11.6, 9, 0.55, 2.0],
    [1.6, -11.4, 8, 0.45, 1.1],
    [-5.6, -6, 5, 0.4, 1.5],
  ]);
  pen.restore();
}

function drawLoad(pen: Pen, look: Look): void {
  const loaded = look.is('loaded');
  if (loaded <= 0.02) return;
  const { tones } = look;
  pen.save();
  pen.fade(Math.min(1, loaded * 1.4));
  pen.translate(-(1 - loaded) * 12, -(1 - loaded) * 14);
  sack(pen, -53, -31, -0.08, tones);
  sack(pen, -38, -31, 0.05, tones);
  sack(pen, -45, -42, 0.16, tones);
  // A barrel at the front, with its hoops.
  blob(
    pen,
    [
      [-29, -30],
      [-30.6, -38],
      [-29, -46],
      [-20, -46],
      [-18.4, -38],
      [-20, -30],
    ],
    tones.ink,
  );
  cuts(pen, tones.cut, [
    [-29.8, -42.4, 10.6, 0.5],
    [-29.8, -33.6, 10.6, 0.5],
    [-24.6, -45, 13, 0.35, Math.PI / 2],
  ]);
  pen.restore();
}

const DRIVING: Pose = {
  ...STANDING,
  torso: 8,
  nearLeg: [72, 58],
  farLeg: [62, 44],
  nearArm: [34, 52],
  farArm: [28, 56],
};

function drawCarter(pen: Pen, look: Look): void {
  const wardrobe = { ...wardrobeOf('farmer'), held: 'nothing' as const };
  const sway = Math.sin(look.travelled * 0.2) * look.moving;
  const joints = solve(blend([[{ ...DRIVING, torso: DRIVING.torso + sway * 3 }, 1]]), [-16, -38]);
  pen.save();
  pen.translate(-3, -1);
  pen.scale(0.94);
  drawFigure(pen, {
    joints,
    wardrobe,
    tones: look.tones,
    wind: 0,
    time: look.time,
    hat: hatPlace(joints, wardrobe, () => 0),
    point: 0,
    spread: 0,
  });
  pen.restore();
}

export const cart: DrawThing = (pen, look) => {
  const { tones, travelled, moving } = look;
  const gait: Gait = {
    kind: 'trot',
    phase: travelled * 0.115,
    go: moving,
    nod: Math.sin(look.time * 0.8 + look.seed) * 0.9 * (1 - moving),
  };
  pen.save();
  pen.translate(29, 0);
  pen.scale(0.9);
  drawHorse(pen, { gait, tones, tack: 'harness' });
  pen.restore();
  pen.sprite(`cart bed ${tones.ink}`, { left: -66, top: -42, width: 112, height: 24 }, look.detail, (sheet) =>
    drawBed(sheet, tones),
  );
  drawLoad(pen, look);
  drawCarter(pen, look);
  line(
    pen,
    [
      [-6, -49],
      [18, -40],
      [52, -41],
    ],
    tones.ink,
    0.7,
  );
  drawWheel(pen, { x: -41, y: -15, radius: 15, turn: travelled / 15, spokes: 10 }, tones);
};
