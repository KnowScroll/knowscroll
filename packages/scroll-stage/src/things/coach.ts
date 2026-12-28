import { blob, box, cuts, dot, limb, line, shape } from '../pen/marks.js';
import type { Pen } from '../pen/pen.js';
import { CREAM, type Tones, YELLOW_RGB } from '../pen/tones.js';
import { drawHorse, type Gait } from './horse.js';
import type { DrawThing, Look } from './look.js';
import { drawChest } from './strongbox.js';
import { drawWheel } from './wheel.js';

/** A window with its curtains drawn back. */
function coachWindow(pen: Pen, x: number, width: number, tones: Tones): void {
  shape(
    pen,
    [
      [x, -42],
      [x + width, -42],
      [x + width, -32],
      [x, -32],
    ],
    CREAM,
    0.2,
  );
  cuts(pen, tones.ink, [
    [x, -42.4, 11, 2.6, 1.35],
    [x + width, -42.4, 11, 2.6, Math.PI - 1.35],
  ]);
}

/** The body on its springs: everything that rides above the axles and does not move by itself. */
function drawBodywork(pen: Pen, tones: Tones): void {
  const { ink, cut } = tones;
  line(
    pen,
    [
      [-24, -17],
      [26, -14],
    ],
    ink,
    2.6,
  );
  line(
    pen,
    [
      [-24, -17],
      [-29, -32],
    ],
    ink,
    1.6,
  );
  line(
    pen,
    [
      [24, -15],
      [21, -30],
    ],
    ink,
    1.6,
  );
  // The boot for the luggage, the round body and the flat roof.
  box(pen, -38, -31, 13, 13, ink, 0.3);
  blob(
    pen,
    [
      [-27, -45],
      [-10, -46.5],
      [12, -46],
      [18, -44.5],
      [19.5, -36],
      [16, -25],
      [8, -17.4],
      [-6, -15.4],
      [-19, -18],
      [-26, -27],
      [-28.5, -37],
    ],
    ink,
  );
  box(pen, -30, -47.6, 52, 3, ink, 0.25);
  shape(
    pen,
    [
      [20, -31],
      [31, -31],
      [36, -21],
      [33, -19.6],
      [29, -27],
      [20, -27],
    ],
    ink,
    0.2,
  );
  coachWindow(pen, -21.5, 9, tones);
  coachWindow(pen, -7, 10, tones);
  coachWindow(pen, 8, 7, tones);
  for (const [from, to] of [
    [
      [-9.6, -43.5],
      [-9.6, -18],
    ],
    [
      [5.4, -43.5],
      [5.4, -19],
    ],
    [
      [-25, -29.6],
      [17, -29.6],
    ],
  ] as const)
    line(pen, [from, to], cut, 0.8);
  dot(pen, 3.4, -28, 0.9, cut);
  cuts(pen, cut, [
    [-22, -23, 12, 0.6, 0.42],
    [8, -21, 8, 0.6, -0.62],
    [-36, -28, 9, 0.45],
    [-36, -22, 9, 0.45],
    [-27.6, -46.6, 46, 0.35],
  ]);
  // A lamp by the driver's seat, not lit: only the thread may shine.
  box(pen, 17.6, -38, 3, 5, ink, 0);
  box(pen, 18.3, -37, 1.6, 2.6, CREAM, 0);
}

function drawDriver(pen: Pen, tones: Tones): void {
  const { ink, cut } = tones;
  limb(pen, [24, -34], [31, -29], 5.6, 4.4, ink);
  limb(pen, [31, -29], [33.5, -21], 4, 3, ink);
  limb(pen, [23, -47], [24, -33], 9, 9.5, ink);
  blob(
    pen,
    [
      [19, -49],
      [15, -38],
      [17, -27],
      [26, -30],
      [28, -47],
    ],
    ink,
  );
  dot(pen, 24, -52, 3.8, ink);
  shape(
    pen,
    [
      [27.2, -53],
      [29.4, -50.8],
      [27, -50.4],
    ],
    ink,
    0,
  );
  blob(
    pen,
    [
      [16.4, -53.6],
      [19, -57.6],
      [24, -60.4],
      [29, -57.4],
      [32, -53.8],
      [26, -53],
      [21, -53],
    ],
    ink,
  );
  cuts(pen, cut, [
    [18, -54.4, 12, 0.6, -0.02],
    [20.6, -47, 13, 0.7, 1.7],
    [24, -48.5, 6, 0.8, 0.1],
  ]);
  line(
    pen,
    [
      [25, -46],
      [32, -39],
      [38, -38.6],
    ],
    ink,
    3.2,
  );
}

/** The whip and the reins. They are live: the lash sways with the road. */
function drawWhip(pen: Pen, sway: number, ink: string): void {
  pen.beginPath();
  pen.moveTo(37, -39);
  pen.lineTo(48, -62 + sway);
  pen.quadraticCurveTo(66, -74 + sway, 70, -52 - sway);
  pen.stroke(ink, 1);
  pen.beginPath();
  pen.moveTo(38, -38);
  pen.quadraticCurveTo(56, -34, 88, -44);
  pen.moveTo(38, -37.4);
  pen.quadraticCurveTo(54, -31, 82, -42);
  pen.stroke(ink, 0.8);
}

function drawLoad(pen: Pen, look: Look): void {
  const loaded = look.is('loaded');
  if (loaded <= 0) return;
  pen.save();
  pen.fade(Math.min(1, loaded * 1.6));
  // It is heaved off the roof and back.
  pen.translate(-4.4 - (1 - loaded) * 14, -47.6 - (1 - loaded) * 16);
  pen.scale(1.2);
  pen.rotate(-(1 - loaded) * 0.5);
  drawChest(pen, { open: 0, thread: look.thread, tones: look.tones });
  pen.restore();
}

export const coach: DrawThing = (pen, look) => {
  const { tones, travelled, moving } = look;
  const jolt = (Math.sin(travelled * 0.23) * 0.7 + Math.sin(travelled * 0.09) * 0.6) * moving;
  const gait = (phase: number): Gait => ({
    kind: 'trot',
    phase: travelled * 0.115 + phase,
    go: moving,
    nod: Math.sin(look.time * 0.8 + phase * 3) * 0.9 * (1 - moving),
  });
  pen.save();
  // Drawn as in the reference, then set so that horses and boot fill the width.
  pen.scale(1.1);
  pen.translate(-31, 0);
  // The light of the money lies behind everything, so that the coach stays black against it.
  const glow = look.is('loaded') * (0.55 + Math.sin(look.time * 2.1) * 0.05);
  if (look.thread && glow > 0) pen.glow(-9, -55, 56, YELLOW_RGB, glow);
  pen.save();
  pen.translate(71, -1);
  pen.scale(0.95);
  drawHorse(pen, { gait: gait(0.9), tones, tack: 'harness', behind: true });
  pen.restore();

  pen.save();
  pen.translate(0, jolt);
  pen.sprite(`coach body ${tones.ink}`, { left: -42, top: -66, width: 84, height: 56 }, look.detail * 1.1, (sheet) => {
    drawBodywork(sheet, tones);
    drawDriver(sheet, tones);
  });
  drawWhip(pen, Math.sin(travelled * 0.045 + look.time * 0.7) * 3, tones.ink);
  drawLoad(pen, look);
  pen.restore();

  line(
    pen,
    [
      [26, -13],
      [84, -27],
    ],
    tones.ink,
    1.8,
  );
  drawWheel(pen, { x: -21, y: -13, radius: 13.4, turn: travelled / 13.4, spokes: 10 }, tones);
  drawWheel(pen, { x: 21, y: -10.4, radius: 10.6, turn: travelled / 10.6, spokes: 10 }, tones);
  pen.save();
  pen.translate(61, 0);
  drawHorse(pen, { gait: gait(0), tones, tack: 'harness' });
  pen.restore();
  pen.restore();
};
