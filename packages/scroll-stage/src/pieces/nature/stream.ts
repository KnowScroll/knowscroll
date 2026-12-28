import { chance, clamp, mix } from '../../pen/numbers.js';
import type { Pen } from '../../pen/pen.js';
import { INK, PAPER, YELLOW, YELLOW_RGB } from '../../pen/tones.js';
import type { DrawPiece, PieceLook } from '../look.js';
import { inked } from './edge.js';

/** One stroke of the stream: a fine waved line, its barbed head at x. `head` 0 leaves the line bare. */
function stroke(pen: Pen, x: number, y: number, long: number, head: number, thread: boolean): void {
  const wave = Math.min(3.2, long * 0.11);
  const colour = thread ? YELLOW : INK;
  const edge = thread ? INK : PAPER;
  pen.beginPath();
  pen.moveTo(x - long, y);
  pen.bezierCurveTo(x - long * 0.66, y - wave * 1.7, x - long * 0.34, y + wave * 1.7, x - head * 4, y);
  inked(pen, 2.4, colour, edge);
  if (head <= 0) return;
  pen.beginPath();
  pen.moveTo(x + 2, y);
  pen.lineTo(x - 8 * head, y - 4.8 * head);
  pen.lineTo(x - 5 * head, y);
  pen.lineTo(x - 8 * head, y + 4.8 * head);
  pen.closePath();
  inked(pen, 1.2, colour, edge);
  pen.fill(colour);
}

/** The rows of strokes, each row a little behind the next. `travel` is how far they have run. */
function field(pen: Pen, travel: number, shorten: number, look: PieceLook): void {
  const { width, height, seed, thread } = look;
  const rows = Math.round(clamp(height / 24, 1, 8));
  const lane = height / rows;
  const perRow = Math.round(clamp(width / 62, 1, 5));
  const long = clamp((width / perRow) * 0.66, 12, 46) * shorten;
  const head = shorten < 0.7 ? 0 : clamp(lane / 16, 0.75, 1.1);
  // The way a stroke's head can go: the stroke stays inside the box, and leaves at the right to come in at the left.
  const room = Math.max(1, width - long);
  for (let row = 0; row < rows; row += 1) {
    const late = chance(row + seed) * room;
    const speed = 0.85 + chance(row * 3 + seed) * 0.3;
    for (let index = 0; index < perRow; index += 1) {
      const place = ((index * room) / perRow + late + travel * speed) % room;
      const x = -width / 2 + long + place;
      const y = -height / 2 + lane * (row + 0.5) + Math.sin(x / 26 + row * 1.7) * Math.min(3, lane * 0.14);
      pen.save();
      pen.fade(clamp(Math.min(place / 12 + 0.2, (room - place) / 12 + 0.2)));
      stroke(pen, x, y, long * (0.84 + chance(row * 7 + index) * 0.16), head, thread);
      pen.restore();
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
    field(pen, time * 34, mix(1, 0.5, still), look);
    pen.restore();
  }
  if (still > 0.01) {
    pen.save();
    pen.fade(still);
    field(pen, 0, 0.46, look);
    pen.restore();
  }
};
