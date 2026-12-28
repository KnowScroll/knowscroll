import { cuts, dot, gouge, line } from '../pen/marks.js';
import { chance, ease, TAU } from '../pen/numbers.js';
import type { Pen, Rgb } from '../pen/pen.js';
import { CREAM, INK, PAPER, YELLOW, YELLOW_RGB } from '../pen/tones.js';
import type { DrawThing, Look } from './look.js';

const HEART = -48;
const RADIUS = 27;
const PALE_RGB: Rgb = [235, 216, 172];
const NIGHT_RGB: Rgb = [20, 18, 13];

/** Twelve straight rays and twelve that wave between them, as engravers have always cut the sun. */
function rays(pen: Pen, strength: number, turn: number, colour: string): void {
  if (strength < 0.02) return;
  pen.save();
  pen.fade(strength);
  for (let ray = 0; ray < 24; ray += 1) {
    pen.save();
    pen.rotate(turn + (ray / 24) * TAU);
    const reach = RADIUS + (ray % 2 === 0 ? 21 : 15);
    pen.beginPath();
    if (ray % 2 === 0) {
      pen.moveTo(RADIUS + 3, -3.6);
      pen.lineTo(reach, 0);
      pen.lineTo(RADIUS + 3, 3.6);
    } else {
      pen.moveTo(RADIUS + 3, -2.6);
      pen.quadraticCurveTo(RADIUS + 8, -5, RADIUS + 11, -0.6);
      pen.quadraticCurveTo(RADIUS + 13, 2, reach, 1.6);
      pen.quadraticCurveTo(RADIUS + 11, 5, RADIUS + 8, 1.6);
      pen.quadraticCurveTo(RADIUS + 6, -0.8, RADIUS + 3, 2.6);
    }
    pen.closePath();
    pen.stroke(INK, 1.7);
    pen.fill(colour);
    pen.restore();
  }
  pen.restore();
}

/** The face of it, turned like wood: rings of short cuts and a few dark spots. */
function disc(pen: Pen, colour: string, detail: number): void {
  const box = { left: -RADIUS - 2, top: -RADIUS - 2, width: RADIUS * 2 + 4, height: RADIUS * 2 + 4 };
  pen.sprite(`sun disc ${colour}`, box, detail, (sheet) => {
    sheet.beginPath();
    sheet.arc(0, 0, RADIUS, 0, TAU);
    sheet.stroke(INK, 2.4);
    sheet.fill(colour);
    for (const [radius, count, width] of [
      [23, 11, 0.85],
      [17, 8, 0.6],
      [10.5, 5, 0.5],
    ] as const) {
      for (let arc = 0; arc < count; arc += 1) {
        const from = (arc / count) * TAU + radius;
        // Cut closer on the side away from the light.
        const long = Math.cos(from - 0.9) > 0 ? 0.62 : 0.3;
        sheet.beginPath();
        sheet.arc(0, 0, radius, from, from + (TAU / count) * long);
        sheet.stroke(INK, width);
      }
    }
    dot(sheet, -7, -5, 2.2, INK);
    dot(sheet, -2.6, -2.8, 1.1, INK);
    dot(sheet, 9, 8, 1.4, INK);
  });
}

/** What is seen round the black moon: streamers of pale gas, longest to the sides, and the last bead of sunlight. */
function corona(pen: Pen, amount: number, { time, thread }: Look): void {
  if (amount < 0.02) return;
  pen.save();
  pen.fade(amount);
  pen.beginPath();
  for (let streamer = 0; streamer < 56; streamer += 1) {
    const angle = (streamer / 56) * TAU;
    const long =
      (9 + chance(streamer) * 13 + Math.abs(Math.cos(angle)) ** 4 * 16) * (1 + Math.sin(time + streamer) * 0.07);
    const x = Math.cos(angle) * (RADIUS + 0.5);
    const y = Math.sin(angle) * (RADIUS + 0.5);
    gouge(pen, x, y, long, 1.5, angle + (Math.cos(angle) > 0 ? 0.12 : -0.12) * Math.sin(angle) * 2);
  }
  pen.fill(thread ? YELLOW : PAPER);
  pen.restore();
}

function diamond(pen: Pen, amount: number, thread: boolean): void {
  if (amount < 0.02) return;
  const [x, y] = [Math.cos(-0.7) * RADIUS, Math.sin(-0.7) * RADIUS];
  pen.glow(x, y, 16 * amount, thread ? YELLOW_RGB : PALE_RGB, 0.95 * amount);
  dot(pen, x, y, 3.2 * amount, PAPER);
  line(
    pen,
    [
      [x - 11 * amount, y],
      [x + 11 * amount, y],
    ],
    PAPER,
    0.9,
  );
  line(
    pen,
    [
      [x, y - 11 * amount],
      [x, y + 11 * amount],
    ],
    PAPER,
    0.9,
  );
}

/** The sun, shining, or with the moon come over it. */
export const sun: DrawThing = (pen, look) => {
  const { time, thread } = look;
  const eclipsed = look.is('eclipsed');
  const colour = thread ? YELLOW : CREAM;
  const dark = ease(0.55, 1, eclipsed);
  pen.save();
  pen.translate(0, HEART);
  pen.glow(0, 0, 66, thread ? YELLOW_RGB : PALE_RGB, (thread ? 0.75 : 0.5) * (1 - dark));
  // The sky itself darkens round an eclipse, or the pale corona would not be seen by day.
  if (dark > 0.01) pen.glow(0, 0, 78, NIGHT_RGB, dark);
  rays(pen, 1 - ease(0, 0.8, eclipsed), time * 0.05, colour);
  corona(pen, dark, look);
  disc(pen, colour, look.detail);
  if (eclipsed > 0.01) {
    // The moon is only seen where it covers the sun.
    pen.save();
    pen.beginPath();
    pen.arc(0, 0, RADIUS + 1.8, 0, TAU);
    pen.clip();
    pen.beginPath();
    pen.arc((1 - eclipsed) * 56, -(1 - eclipsed) * 12, RADIUS + 0.4, 0, TAU);
    pen.fill(INK);
    cuts(pen, '#38352E', [
      [(1 - eclipsed) * 56 - 14, -(1 - eclipsed) * 12 - 9, 20, 1, 0.4],
      [(1 - eclipsed) * 56 - 6, -(1 - eclipsed) * 12 + 10, 18, 0.9, -0.2],
    ]);
    pen.restore();
  }
  diamond(pen, ease(0.92, 1, eclipsed), thread);
  pen.restore();
};
