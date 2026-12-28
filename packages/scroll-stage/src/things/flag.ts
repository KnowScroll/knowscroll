import { blob, cuts, dot, limb, line, shape, type Spot } from '../pen/marks.js';
import { clamp, mix } from '../pen/numbers.js';
import type { Pen } from '../pen/pen.js';
import { CREAM, INK, YELLOW, YELLOW_LIGHT } from '../pen/tones.js';
import { sweep } from './carve.js';
import type { DrawThing, Look } from './look.js';

const POLE_X = -26;
const TOP = -112;
const FLY = 58;
const DROP = 36;

/** The pole with its finial, the cleat for the line and the stones that hold its foot. */
function drawPole(pen: Pen, { tones }: Look): void {
  const { ink, cut, paper } = tones;
  blob(
    pen,
    [
      [POLE_X - 13, 1],
      [POLE_X - 9, -5],
      [POLE_X - 2, -7],
      [POLE_X + 6, -5.4],
      [POLE_X + 13, 1],
    ],
    ink,
  );
  cuts(pen, cut, [
    [POLE_X - 9, -3.4, 7, 0.7, -0.35],
    [POLE_X + 2, -4.8, 7, 0.7, 0.3],
    [POLE_X - 2, -1.4, 6, 0.55, 0.1],
  ]);
  limb(pen, [POLE_X, -3], [POLE_X, TOP], 5, 3.4, ink);
  cuts(pen, cut, [
    [POLE_X - 0.8, -40, 30, 0.6, -Math.PI / 2],
    [POLE_X - 0.6, -78, 26, 0.5, -Math.PI / 2],
  ]);
  dot(pen, POLE_X, TOP - 3, 4, ink);
  dot(pen, POLE_X - 1.2, TOP - 4.2, 1.1, paper);
  shape(
    pen,
    [
      [POLE_X - 2.2, TOP - 6],
      [POLE_X, TOP - 11],
      [POLE_X + 2.2, TOP - 6],
    ],
    ink,
    0,
  );
  line(
    pen,
    [
      [POLE_X + 2.4, TOP + 1],
      [POLE_X + 6, -60],
      [POLE_X + 2.6, -26],
    ],
    ink,
    0.8,
  );
  line(
    pen,
    [
      [POLE_X - 4, -28],
      [POLE_X + 4.6, -25],
    ],
    ink,
    2.4,
  );
}

/** How the cloth stands off the line it hangs from, `along` of the way out: the wave grows toward the free end. */
const wave = (along: number, time: number): number => Math.sin(along * 7.4 - time * 3.2) * 6.4 * along;

/** The flag itself. `spread` is 1 when it flies and less as it is hauled down and gathered to the pole. */
function drawCloth(pen: Pen, look: Look, spread: number): void {
  const { thread, time, tones } = look;
  const length = FLY * spread;
  /** A spot of the cloth, `along` the fly and `down` the hoist, both from 0 to 1. */
  const at = (along: number, down: number): Spot => [
    POLE_X + 1 + along * length,
    down * DROP + wave(along, time) + along * along * 7 * (1.6 - spread),
  ];
  const steps = Array.from({ length: 13 }, (_, step) => step / 12);
  const band = (from: number, to: number, end: number): readonly Spot[] => [
    ...steps.map((along) => at(along * end, from)),
    ...[...steps].reverse().map((along) => at(along * end, to)),
  ];
  const ground = thread ? YELLOW : tones.ink;
  // A swallow tail: the free end is notched.
  const outline: readonly Spot[] = [
    ...steps.map((along) => at(along, 0)),
    at(0.82, 0.5),
    ...[...steps].reverse().map((along) => at(along, 1)),
  ];
  shape(pen, outline, ground, 0.35);
  line(pen, [...outline, outline[0]!], INK, 1.3);
  shape(pen, band(0.34, 0.66, 0.8), thread ? INK : CREAM, 0.3);
  // Folds: a light where the cloth turns toward us and a shade where it turns away, bent as the wave runs.
  for (const [along, light] of [
    [0.22, true],
    [0.46, false],
    [0.66, true],
    [0.86, false],
  ] as const) {
    const colour = light ? (thread ? YELLOW_LIGHT : tones.cut) : thread ? INK : tones.mid;
    sweep(pen, at(along + 0.05, 0.06), at(along - 0.03, 0.4), at(along - 0.07, 0.9), 1.6 * spread, colour);
    sweep(pen, at(along + 0.11, 0.62), at(along + 0.07, 0.78), at(along + 0.02, 0.95), 0.9 * spread, colour);
  }
  for (const down of [0.1, 0.9]) dot(pen, ...at(0.02, down), 1.3, thread ? INK : CREAM);
}

export const flag: DrawThing = (pen, look) => {
  const up = clamp(look.is('up'));
  drawPole(pen, look);
  if (up <= 0.02) return;
  pen.save();
  // Hauled down the pole, gathering as it goes, and taken off at the foot.
  pen.translate(0, mix(-50, TOP + 3, up));
  pen.fade(clamp(up * 4));
  drawCloth(pen, look, mix(0.16, 1, up));
  pen.restore();
};
