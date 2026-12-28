import { blob, cuts, gouge, type Spot } from '../pen/marks.js';
import { series, TAU } from '../pen/numbers.js';
import type { Pen, Rgb } from '../pen/pen.js';
import { CREAM, INK, WARM, YELLOW, YELLOW_RGB } from '../pen/tones.js';
import type { DrawThing } from './look.js';

const HEART = -42;
const RADIUS = 40;
const PALE_RGB: Rgb = [235, 216, 172];

/** The dark seas, as they are seen: the man in the moon is left to the reader. */
const SEAS: readonly (readonly Spot[])[] = [
  [
    [-24, -20],
    [-12, -28],
    [0, -24],
    [-2, -14],
    [-14, -10],
    [-22, -12],
  ],
  [
    [4, -22],
    [16, -20],
    [20, -10],
    [10, -4],
    [2, -12],
  ],
  [
    [-32, -6],
    [-22, -8],
    [-16, 4],
    [-22, 16],
    [-32, 12],
  ],
  [
    [12, -2],
    [24, -4],
    [30, 6],
    [20, 12],
    [14, 8],
  ],
  [
    [-10, 0],
    [2, -4],
    [6, 6],
    [-4, 10],
  ],
];

function surface(pen: Pen, colour: string): void {
  pen.beginPath();
  pen.arc(0, 0, RADIUS, 0, TAU);
  pen.fill(colour);
  for (const sea of SEAS) {
    pen.save();
    pen.fade(0.75);
    blob(pen, sea, WARM[0]);
    pen.restore();
  }
  const next = series(61);
  // Craters: a ring lit on one lip and shadowed on the other.
  for (const [x, y, radius] of [
    [8, 24, 7],
    [24, -18, 4.4],
    [-18, 22, 4],
    [28, 18, 3.4],
    [-4, -34, 3.2],
    [18, 30, 2.6],
    [32, -2, 2.8],
    [-28, -24, 2.4],
    [-2, 32, 2.2],
  ] as const) {
    pen.beginPath();
    pen.arc(x, y, radius, 0.6, 3.9);
    pen.stroke(WARM[2], radius * 0.2 + 0.35);
    pen.beginPath();
    pen.arc(x, y, radius, 3.9, 6.6);
    pen.stroke(WARM[1], radius * 0.1 + 0.2);
  }
  // Rays thrown out by the great crater near the foot.
  pen.beginPath();
  for (let ray = 0; ray < 11; ray += 1) {
    const angle = (ray / 11) * TAU + 0.2;
    gouge(pen, 8 + Math.cos(angle) * 9, 24 + Math.sin(angle) * 9, 4 + next() * 4, 0.5, angle);
  }
  pen.fill(WARM[1]);
  // The limb turns away from us: short cuts that follow the round of it.
  pen.beginPath();
  for (let index = 0; index < 46; index += 1) {
    const angle = next() * TAU;
    const reach = RADIUS - 2 - next() * next() * 9;
    gouge(pen, Math.cos(angle) * reach, Math.sin(angle) * reach, 5 + next() * 7, 0.55, angle + Math.PI / 2);
  }
  pen.fill(WARM[1]);
}

/** The lit part: the right edge of the globe, closed by the shadow line. `bulge` is 1 for full, 0 for half. */
function lit(pen: Pen, bulge: number): void {
  pen.beginPath();
  pen.moveTo(0, -RADIUS);
  pen.arc(0, 0, RADIUS, -Math.PI / 2, Math.PI / 2);
  const reach = -bulge * RADIUS * 1.335;
  pen.bezierCurveTo(reach, RADIUS, reach, -RADIUS, 0, -RADIUS);
  pen.closePath();
}

/** The moon, full, half or a crescent. */
export const moon: DrawThing = (pen, look) => {
  const { thread } = look;
  const bulge = look.is('full') - look.is('crescent') * 0.56;
  const colour = thread ? YELLOW : CREAM;
  pen.save();
  pen.translate(0, HEART);
  pen.rotate(-0.28);
  pen.glow(bulge < 0.5 ? 12 : 0, 0, 62, thread ? YELLOW_RGB : PALE_RGB, thread ? 0.55 : 0.3 + 0.15 * bulge);
  if (bulge < 0.99) {
    // The unlit part is only just to be made out.
    pen.save();
    pen.fade(0.11);
    pen.beginPath();
    pen.arc(0, 0, RADIUS - 0.5, 0, TAU);
    pen.fill(INK);
    pen.restore();
    cuts(pen, WARM[2], [
      [-31, -14, 16, 0.6, 1.9],
      [-34, 2, 14, 0.6, 1.5],
      [-24, 22, 16, 0.6, 0.9],
    ]);
  }
  lit(pen, bulge);
  pen.stroke(INK, 1.6);
  pen.save();
  lit(pen, bulge);
  pen.clip();
  pen.sprite(`moon ${colour}`, { left: -41, top: -41, width: 82, height: 82 }, look.detail, (sheet) =>
    surface(sheet, colour),
  );
  pen.restore();
  pen.restore();
};
