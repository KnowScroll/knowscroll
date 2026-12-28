import type { Spot } from '../../pen/marks.js';
import { chance, clamp } from '../../pen/numbers.js';
import type { Pen } from '../../pen/pen.js';
import { INK, PAPER, YELLOW, YELLOW_RGB } from '../../pen/tones.js';
import { RIM } from '../rim.js';
import type { DrawPiece, PieceLook } from '../look.js';

const STEPS = 28;

/** A pointed head at the front of a line, turned as the line runs there. */
function head(pen: Pen, [x, y]: Spot, turn: number, size: number, thread: boolean): void {
  pen.save();
  pen.translate(x, y);
  pen.rotate(turn);
  pen.beginPath();
  pen.moveTo(size, 0);
  pen.lineTo(-size * 0.7, -size * 0.8);
  pen.lineTo(-size * 0.25, 0);
  pen.lineTo(-size * 0.7, size * 0.8);
  pen.closePath();
  pen.stroke(thread ? INK : PAPER, RIM * 2);
  pen.fill(thread ? YELLOW : INK);
  pen.restore();
}

/**
 * Long wavy lines, row under row, all bending with one another. `travel` is how far the water has run; `arrows` says
 * whether each line has a head, which only running water has.
 */
function current(pen: Pen, travel: number, arrows: boolean, look: PieceLook): void {
  const { width, height, seed, thread } = look;
  const rows = Math.round(clamp(height / 26, 2, 6));
  const lane = height / rows;
  const size = clamp(Math.min(lane * 0.3, width * 0.1), 4, 9);
  const swell = clamp(lane * 0.2, 1.6, 7);
  const wave = clamp(width / 3, 34, 90);
  for (let row = 0; row < rows; row += 1) {
    const level = -height / 2 + lane * (row + 0.5);
    const course = (x: number): number => level + Math.sin(((x - travel) / wave) * Math.PI * 2 + seed) * swell;
    // The lines start and stop a little unevenly, as water does.
    const tail = -width / 2 + 3 + chance(row + seed) * width * 0.12;
    const front = width / 2 - 3 - size - chance(row * 5 + seed) * width * 0.12;
    const trace = (): void => {
      pen.beginPath();
      for (let step = 0; step <= STEPS; step += 1) {
        const x = tail + ((front - tail) * step) / STEPS;
        if (step === 0) pen.moveTo(x, course(x));
        else pen.lineTo(x, course(x));
      }
    };
    const thick = clamp(lane * 0.14, 2.2, 3.8);
    trace();
    pen.stroke(thread ? INK : PAPER, thick + RIM * 2);
    pen.stroke(thread ? YELLOW : INK, thick);
    if (arrows) head(pen, [front, course(front)], Math.atan2(course(front) - course(front - 6), 6), size, thread);
  }
}

/** A stream that runs to the right: air, heat, a current. Still, its lines lie where they are and point nowhere. */
export const drawStream: DrawPiece = (pen, look) => {
  const { width, height, time, thread } = look;
  const still = look.is('still');
  if (thread) pen.glow(0, 0, Math.max(width, height) * 0.55, YELLOW_RGB, 0.3);
  if (still < 0.99) {
    pen.save();
    pen.fade(1 - still);
    current(pen, time * 40, true, look);
    pen.restore();
  }
  if (still > 0.01) {
    pen.save();
    pen.fade(still);
    current(pen, 0, false, look);
    pen.restore();
  }
};
