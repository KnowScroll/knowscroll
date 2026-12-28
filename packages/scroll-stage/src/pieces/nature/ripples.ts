import { dot } from '../../pen/marks.js';
import { chance, clamp, mix, TAU } from '../../pen/numbers.js';
import type { Pen } from '../../pen/pen.js';
import { INK, PAPER, YELLOW, YELLOW_RGB } from '../../pen/tones.js';
import type { DrawPiece } from '../look.js';
import { inked } from './edge.js';

/** One ring, with a finer one close inside it as a second cut of the same wave. */
function ring(pen: Pen, radius: number, turn: number, thread: boolean, width: number): void {
  pen.beginPath();
  pen.arc(0, 0, radius, 0, TAU);
  inked(pen, width, thread ? YELLOW : INK, thread ? INK : PAPER);
  if (radius < 16) return;
  pen.beginPath();
  for (const from of [turn, turn + Math.PI]) {
    pen.moveTo(Math.cos(from) * (radius - 4.6), Math.sin(from) * (radius - 4.6));
    pen.arc(0, 0, radius - 4.6, from, from + 1.5);
  }
  pen.stroke(thread ? YELLOW : INK, 0.9);
}

/** Rings that go out from the middle, for a sound or a pull. Still, they stand where they are. */
export const drawRipples: DrawPiece = (pen, { width, time, seed, thread, is }) => {
  const outer = width / 2 - 3;
  const count = Math.round(clamp(outer / 18, 2, 5));
  const still = is('still');
  if (thread) pen.glow(0, 0, outer, YELLOW_RGB, 0.3);
  for (let index = 0; index < count; index += 1) {
    const running = (((time * 0.22 + index / count) % 1) + 1) % 1;
    const share = mix(running, (index + 0.6) / count, still);
    const radius = Math.max(3, outer * (0.12 + share * 0.88));
    pen.save();
    // A ring fades as it grows, and comes into being without a jump.
    pen.fade(clamp(mix(Math.min(running * 6, (1 - running) * 1.8 + 0.15), 1 - share * 0.55, still)));
    ring(pen, radius, chance(index + seed) * TAU, thread, mix(3.2, 1.4, share));
    pen.restore();
  }
  dot(pen, 0, 0, clamp(outer * 0.07, 2.4, 6) + 1.6, thread ? INK : PAPER);
  dot(pen, 0, 0, clamp(outer * 0.07, 2.4, 6), thread ? YELLOW : INK);
};
