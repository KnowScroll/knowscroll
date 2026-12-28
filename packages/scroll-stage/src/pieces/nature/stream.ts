import type { Spot } from '../../pen/marks.js';
import { chance, clamp, mix } from '../../pen/numbers.js';
import type { Pen } from '../../pen/pen.js';
import { INK, PAPER, YELLOW, YELLOW_RGB } from '../../pen/tones.js';
import { RIM } from '../rim.js';
import type { DrawPiece, PieceLook } from '../look.js';

/** One line of the current: where its front stands, how long and thick it is, and the course it follows. */
interface Stroke {
  readonly front: number;
  readonly long: number;
  readonly thick: number;
  readonly course: (x: number) => number;
  /** 1 is thick in front and thin behind, as running water is cut; 0 is even at both ends: it stands. */
  readonly running: number;
}

const STEPS = 14;

/** The black shape of one stroke inside the box. Towards both sides of the box it thins to nothing. */
function stroke(pen: Pen, { front, long, thick, course, running }: Stroke, width: number, thread: boolean): void {
  const tail = Math.max(-width / 2, front - long);
  const head = Math.min(width / 2, front);
  if (head - tail < 14) return;
  const upper: Spot[] = [];
  const lower: Spot[] = [];
  for (let step = 0; step <= STEPS; step += 1) {
    const x = mix(tail, head, step / STEPS);
    const share = clamp((x - front + long) / long);
    // The taper: a long thin tail, the full width close behind a blunt front.
    const tapered = share ** 1.5 * Math.min(1, Math.sqrt((1 - share) * 9 + 0.05));
    const even = Math.sin(Math.PI * (0.06 + share * 0.88));
    const inside = clamp((width / 2 - Math.abs(x)) / 12 + 0.12);
    const half = Math.max(0.45, (thick / 2) * mix(even, tapered, running) * inside);
    upper.push([x, course(x) - half]);
    lower.unshift([x, course(x) + half]);
  }
  pen.beginPath();
  [...upper, ...lower].forEach(([x, y], index) => (index === 0 ? pen.moveTo(x, y) : pen.lineTo(x, y)));
  pen.closePath();
  pen.stroke(thread ? INK : PAPER, RIM * 2);
  pen.fill(thread ? YELLOW : INK);
}

/**
 * The lines of the current, row under row, all bending with one another. `travel` is how far the water has run;
 * `running` is 0 for the short even strokes of water that stands.
 */
function current(pen: Pen, travel: number, running: number, look: PieceLook): void {
  const { width, height, seed, thread } = look;
  const rows = Math.round(clamp(height / 21, 1, 8));
  const lane = height / rows;
  const thick = clamp(lane * 0.3, 3.8, 6) * mix(0.62, 1, running);
  const each = Math.round(clamp(width / 70, 1, 4));
  const long = clamp((width / each) * 0.86, 18, 130) * mix(0.55, 1, running);
  const swell = clamp(lane * 0.24, 2.2, 7);
  for (let row = 0; row < rows; row += 1) {
    const level = -height / 2 + lane * (row + 0.5);
    const course = (x: number): number => level + Math.sin(x / 27 + row * 0.55 + seed) * swell;
    const period = width + long * running;
    const late = chance(row + seed) * period;
    const speed = 0.9 + chance(row * 3 + seed) * 0.22;
    for (let index = 0; index < each; index += 1) {
      const along = ((((index * period) / each + late + travel * speed) % period) + period) % period;
      // Still water keeps its strokes well inside the box.
      const front = running > 0.5 ? -width / 2 + along : -width / 2 + long + (along / period) * (width - long);
      const size = long * (0.82 + chance(row * 7 + index) * 0.18);
      stroke(pen, { front, long: size, thick, course, running }, width, thread);
      if (lane < 19) continue;
      // A finer line runs beside it, a little behind.
      const beside = { front: front - size * 0.3, long: size * 0.5, thick: thick * 0.55, running };
      stroke(pen, { ...beside, course: (x) => course(x) + lane * 0.34 }, width, thread);
    }
  }
}

/** A stream that runs to the right: air, heat, a current. Still, its strokes are short and stand where they are. */
export const drawStream: DrawPiece = (pen, look) => {
  const { width, height, time, thread } = look;
  const still = look.is('still');
  if (thread) pen.glow(0, 0, Math.max(width, height) * 0.55, YELLOW_RGB, 0.3);
  if (still < 0.99) {
    pen.save();
    pen.fade(1 - still);
    current(pen, time * 40, 1, look);
    pen.restore();
  }
  if (still > 0.01) {
    pen.save();
    pen.fade(still);
    current(pen, 0, 0, look);
    pen.restore();
  }
};
