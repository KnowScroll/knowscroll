import { curve, dot, line, ring, type Spot } from '../../pen/marks.js';
import { chance, mix, TAU } from '../../pen/numbers.js';
import type { Pen } from '../../pen/pen.js';
import { FLESH, PAPER, WARM, WATER, YELLOW, YELLOW_RGB } from '../../pen/tones.js';
import type { DrawThing, Look } from '../look.js';

const CENTRE = -38;
const [INNER, OUTER]: readonly [Spot, Spot] = [
  [-52, CENTRE + 4],
  [54, CENTRE - 3],
];

/** The line of a lid from corner to corner; `high` is how far its middle stands from them. */
function lid(pen: Pen, high: number, back = false): void {
  const [from, to] = back ? [OUTER, INNER] : [INNER, OUTER];
  const [near, far] = back ? [30, -30] : [-30, 30];
  if (!back) pen.moveTo(...from);
  pen.bezierCurveTo(near, CENTRE + high * 1.33, far, CENTRE + high * 1.33, ...to);
}

/** The place on a lid's line, for setting lashes. */
function onLid(high: number, share: number): Spot {
  const at = (a: number, b: number, c: number, d: number): number =>
    a * (1 - share) ** 3 + 3 * b * share * (1 - share) ** 2 + 3 * c * share ** 2 * (1 - share) + d * share ** 3;
  const bend = CENTRE + high * 1.33;
  return [at(INNER[0], -30, 30, OUTER[0]), at(INNER[1], bend, bend, OUTER[1])];
}

function iris(pen: Pen, gaze: number, { tones, thread, time }: Look): void {
  const { ink, paper } = tones;
  pen.save();
  pen.translate(gaze, CENTRE);
  dot(pen, 0, 0, 21, ink);
  dot(pen, 0, 0, 19, thread ? YELLOW : WATER);
  // The fine fibres that ray out from the pupil.
  for (let fibre = 0; fibre < 56; fibre += 1) {
    const angle = (fibre / 56) * TAU;
    const [from, to] = [9 + chance(fibre) * 3, 14 + chance(fibre + 9) * 5];
    line(
      pen,
      [
        [Math.cos(angle) * from, Math.sin(angle) * from],
        [Math.cos(angle) * to, Math.sin(angle) * to],
      ],
      fibre % 3 === 0 ? paper : ink,
      0.6,
    );
  }
  ring(pen, 0, 0, 11, 0.8, ink);
  dot(pen, 0, 0, 8.4 + Math.sin(time * 0.7) * 0.7, ink);
  dot(pen, -6, -6, 3.6, PAPER);
  dot(pen, 5.4, 5.8, 1.4, PAPER);
  pen.restore();
}

function lashes(pen: Pen, high: number, down: number, { tones }: Look): void {
  for (let lash = 0; lash < 17; lash += 1) {
    const share = 0.1 + lash * 0.052;
    const [x, y] = onLid(high, share);
    const lean = (share - 0.42) * 16;
    const long = 7 + Math.sin(share * Math.PI) * 5 + chance(lash) * 2;
    pen.beginPath();
    pen.moveTo(x, y);
    // Open they curl upward, shut they hang down.
    pen.quadraticCurveTo(x + lean * 0.4, y - long * mix(0.8, -0.7, down), x + lean, y - long * mix(1, -1, down));
    pen.stroke(tones.ink, 1.4);
  }
}

/** The brow above, stroke by stroke. */
function brow(pen: Pen, { tones }: Look): void {
  for (let hair = 0; hair < 34; hair += 1) {
    const share = hair / 33;
    const x = -50 + share * 104;
    const y = -67 - Math.sin(share * 2.6 + 0.25) * 9 + chance(hair) * 3;
    line(
      pen,
      [
        [x, y + 3],
        [x + 7 + chance(hair + 3) * 3, y - 1 + share * 4],
      ],
      tones.ink,
      2.2 - share * 1.2,
    );
  }
}

/** An eye from the front: wide open, or with the lid drawn down. */
export const eye: DrawThing = (pen, look) => {
  const { ink } = look.tones;
  const shut = look.is('closed');
  // Now and then an open eye blinks.
  const phase = (((look.time * 0.23 + 0.5) % 1) + 1) % 1;
  const blink = phase < 0.05 ? Math.sin((phase / 0.05) * Math.PI) : 0;
  const closing = Math.max(shut, blink);
  const top = mix(-21, 12, closing);
  if (look.thread) pen.glow(0, CENTRE, 62, YELLOW_RGB, 0.6);
  brow(pen, look);
  if (closing < 0.98) {
    pen.save();
    pen.beginPath();
    lid(pen, top);
    lid(pen, 19 + closing * -4, true);
    pen.closePath();
    pen.fill(PAPER);
    pen.clip();
    iris(pen, Math.sin(look.time * 0.6) * 4, look);
    // The shadow the upper lid lays on the ball.
    pen.beginPath();
    lid(pen, top + 3.4);
    pen.stroke(WARM[1], 4);
    pen.restore();
    pen.beginPath();
    lid(pen, 19 + closing * -4);
    pen.stroke(ink, 2);
  }
  // The upper lid itself, its flesh and the fold above it.
  pen.beginPath();
  lid(pen, top);
  lid(pen, -27, true);
  pen.closePath();
  pen.fill(FLESH);
  pen.beginPath();
  lid(pen, -27);
  pen.stroke(ink, 1.4);
  pen.beginPath();
  lid(pen, top);
  pen.stroke(ink, 3.6);
  lashes(pen, top, shut, look);
  curve(
    pen,
    [
      [-48, CENTRE + 9],
      [-22, CENTRE + 23],
      [8, CENTRE + 26],
      [34, CENTRE + 18],
    ],
    false,
  );
  pen.stroke(ink, 1.1);
  dot(pen, INNER[0] + 4, INNER[1] + 0.4, 2.4, FLESH);
  // Hatching under the eye, as a copper plate shades it.
  for (let row = 0; row < 3; row += 1) {
    pen.beginPath();
    pen.moveTo(-36 + row * 8, CENTRE + 26 + row * 3.4);
    pen.quadraticCurveTo(0, CENTRE + 35 + row * 2.6, 36 - row * 8, CENTRE + 24 + row * 3.4);
    pen.stroke(ink, 0.7, [8, 3]);
  }
};
