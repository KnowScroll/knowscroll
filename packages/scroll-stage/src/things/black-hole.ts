import { dot, gouge, line, type Spot } from '../pen/marks.js';
import { chance, mix, TAU } from '../pen/numbers.js';
import type { Pen } from '../pen/pen.js';
import { CREAM, EMBER_RGB, INK, PAPER, WARM, YELLOW, YELLOW_RGB } from '../pen/tones.js';
import type { Rgb } from '../pen/pen.js';
import type { DrawThing } from './look.js';

const HEART = -65;
const HORIZON = 27;
const DARK_RGB: Rgb = [20, 18, 13];
/** How flat the disc of matter lies to the eye. */
const FLAT = 0.2;

/** Streaks of gas going round, quicker the nearer they are. */
function swirl(pen: Pen, inner: number, outer: number, near: boolean, time: number): void {
  pen.beginPath();
  for (let streak = 0; streak < 60; streak += 1) {
    const out = mix(inner, outer, chance(streak + 3) ** 1.3);
    const angle = chance(streak) * TAU + time * (38 / out);
    if (Math.sin(angle) > 0 !== near) continue;
    const span = 0.16 + chance(streak + 9) * 0.3;
    const at = (turn: number): Spot => [Math.cos(turn) * out, Math.sin(turn) * out * FLAT];
    const [x, y] = at(angle);
    const [endX, endY] = at(angle + span);
    gouge(pen, x, y, Math.hypot(endX - x, endY - y), 0.9, Math.atan2(endY - y, endX - x));
  }
  pen.fill(INK);
}

/** One half of the flat disc that goes round it: the far half behind, the near half in front. */
function accretion(pen: Pen, outer: number, near: boolean, colour: string, time: number): void {
  const inner = HORIZON * 1.34;
  const [from, to] = near ? [0, Math.PI] : [Math.PI, TAU];
  pen.beginPath();
  pen.ellipse(0, 0, outer, outer * FLAT, 0, from, to);
  for (let step = 0; step <= 20; step += 1) {
    const angle = to - (step / 20) * Math.PI;
    pen.lineTo(Math.cos(angle) * inner, Math.sin(angle) * inner * FLAT * 1.7);
  }
  pen.closePath();
  pen.fill(colour);
  pen.beginPath();
  pen.ellipse(0, 0, outer, outer * FLAT, 0, from, to);
  pen.stroke(INK, 1.6);
  swirl(pen, inner, outer, near, time);
}

/** The light of the far side, bent up over the top and down under the bottom. */
function lensed(pen: Pen, width: number, colour: string): void {
  for (const [from, to, share] of [
    [Math.PI * 0.94, Math.PI * 2.06, 1],
    [Math.PI * 0.14, Math.PI * 0.86, 0.45],
  ] as const) {
    pen.beginPath();
    pen.arc(0, 0, HORIZON + 4 + (width * share) / 2, from, to);
    pen.stroke(INK, width * share + 2.6);
    pen.stroke(colour, width * share);
    pen.beginPath();
    pen.arc(0, 0, HORIZON + 4 + width * share * 0.55, from + 0.12, to - 0.3);
    pen.stroke(INK, 0.7, [13, 6, 5, 4]);
  }
}

/** Two narrow jets thrown out along the axis, matter racing out along them. */
function jets(pen: Pen, amount: number, colour: string, time: number): void {
  for (const way of [-1, 1] as const) {
    const long = (72 + Math.sin(time * 6 + way) * 3) * amount;
    pen.beginPath();
    pen.moveTo(-8, way * HORIZON);
    pen.quadraticCurveTo(-2.4, way * (HORIZON + 16), -0.4, way * long);
    pen.lineTo(0.4, way * long);
    pen.quadraticCurveTo(2.4, way * (HORIZON + 16), 8, way * HORIZON);
    pen.closePath();
    pen.stroke(INK, 2.8);
    pen.fill(colour);
    // Chevrons that run outwards show which way it goes.
    for (let knot = 0; knot < 3; knot += 1) {
      const age = (((time * 0.9 + knot / 3) % 1) + 1) % 1;
      const y = way * mix(HORIZON + 12, long - 8, age);
      const half = 3.6 * (1 - age * 0.7);
      line(
        pen,
        [
          [-half, y - way * half],
          [0, y],
          [half, y - way * half],
        ],
        INK,
        1,
      );
    }
  }
}

/** A star being drawn apart: pulled to a point on the side of the hole, its stuff leaves it in a thread that winds in. */
function prey(pen: Pen, amount: number, colour: string, time: number): void {
  if (amount < 0.02) return;
  pen.save();
  pen.fade(amount);
  // The thread: broad where it leaves the star, fine where it falls into the disc.
  pen.beginPath();
  pen.moveTo(-64, -45);
  pen.bezierCurveTo(-34, -58, 22, -58, 45, -30);
  pen.bezierCurveTo(56, -16, 52, -4, 38, 1);
  pen.bezierCurveTo(46, -10, 45, -19, 36, -29);
  pen.bezierCurveTo(14, -47, -22, -48, -56, -31);
  pen.closePath();
  pen.stroke(INK, 2.2);
  pen.fill(colour);
  pen.beginPath();
  pen.moveTo(-58, -40);
  pen.bezierCurveTo(-30, -53, 20, -53, 41, -30);
  pen.stroke(INK, 0.9, [11, 4, 6, 4]);
  // The star itself, drawn out towards what eats it.
  pen.beginPath();
  pen.moveTo(-50, -41);
  pen.bezierCurveTo(-62, -51, -66, -54, -74, -53);
  pen.bezierCurveTo(-92, -51, -92, -22, -74, -20);
  pen.bezierCurveTo(-64, -19, -60, -30, -50, -41);
  pen.closePath();
  pen.stroke(INK, 2.4);
  pen.fill(colour);
  for (let grain = 0; grain < 9; grain += 1) {
    const x = -82 + chance(grain) * 16;
    const y = -44 + chance(grain + 5) * 17 + Math.sin(time * 2 + grain) * 0.8;
    dot(pen, x, y, 0.8 + chance(grain + 2), INK);
  }
  pen.restore();
}

/** A black hole: a disc nothing comes out of, ringed by bent light; quiet, or feeding on a star. */
export const blackHole: DrawThing = (pen, look) => {
  const { time, thread } = look;
  const feeding = look.is('feeding');
  const colour = thread ? YELLOW : CREAM;
  const outer = mix(56, 84, feeding);
  const disc = thread || feeding > 0.5 ? colour : WARM[0];
  pen.save();
  pen.translate(0, HEART);
  // The sky darkens round it, so that the pale ring shows by day.
  pen.glow(0, 0, 92, DARK_RGB, 0.62);
  if (thread || feeding > 0)
    pen.glow(0, 0, 80, thread ? YELLOW_RGB : EMBER_RGB, (thread ? 0.55 : 0.35) * Math.max(feeding, 0.5));
  if (feeding > 0.01) jets(pen, feeding, colour, time);
  pen.rotate(-0.09);
  accretion(pen, outer, false, disc, time);
  lensed(pen, mix(3.4, 12, feeding), disc);
  pen.beginPath();
  pen.arc(0, 0, HORIZON, 0, TAU);
  pen.fill(INK);
  pen.beginPath();
  pen.arc(0, 0, HORIZON + 2.6, 0, TAU);
  pen.stroke(thread ? YELLOW : PAPER, mix(1.3, 2.4, feeding));
  accretion(pen, outer, true, disc, time);
  prey(pen, feeding, colour, time);
  pen.restore();
};
