import { dot, line } from '../../pen/marks.js';
import { chance, clamp } from '../../pen/numbers.js';
import type { Pen } from '../../pen/pen.js';
import { CREAM, INK, PAPER, WARM, YELLOW } from '../../pen/tones.js';
import type { DrawPiece, PieceLook } from '../look.js';
import { along } from './along.js';

interface Lipid {
  readonly x: number;
  readonly y: number;
  /** 1 hangs its tails downwards, -1 upwards. */
  readonly down: 1 | -1;
  readonly lean: number;
}

/** One small round head with two thin tails that wave. */
function lipid(pen: Pen, { x, y, down, lean }: Lipid, radius: number, tail: number, thread: boolean): void {
  pen.save();
  pen.translate(x, y);
  pen.rotate(lean);
  for (const side of [-1, 1]) {
    const from = side * radius * 0.45;
    pen.beginPath();
    pen.moveTo(from, down * radius * 0.6);
    pen.quadraticCurveTo(from + side * 1.3, down * (radius + tail * 0.45), from * 0.5, down * (radius + tail));
    pen.stroke(INK, 0.9);
  }
  dot(pen, 0, 0, radius + 1.5, PAPER);
  dot(pen, 0, 0, radius + 0.6, INK);
  dot(pen, 0, 0, radius - 0.6, thread ? YELLOW : WARM[0]);
  // Each bead is round: it lies in shade on its right.
  pen.beginPath();
  pen.arc(0, 0, radius * 0.58, -0.9, 1.1);
  pen.stroke(INK, 1.1);
  pen.restore();
}

/** The pale fatty middle in which the tails hang, broken where the wall is. */
function middle(pen: Pen, long: number, half: number, gap: number, thread: boolean): void {
  pen.save();
  pen.fade(0.9);
  for (const [from, to] of [
    [-long / 2, -gap / 2],
    [gap / 2, long / 2],
  ] as const) {
    if (to - from < 1) continue;
    pen.beginPath();
    pen.rect(from, -half, to - from, half * 2);
    pen.fill(thread ? '#FFF0A0' : CREAM);
  }
  pen.restore();
}

function wall(pen: Pen, long: number, thick: number, look: PieceLook): void {
  const { time, seed, thread } = look;
  const broken = look.is('broken');
  const radius = clamp(thick * 0.16, 2.4, 7);
  const rows = thick / 2 - radius - 1.5;
  const tail = Math.max(2, rows - radius - 0.8);
  const step = radius * 2 + 1.2;
  const count = Math.max(2, Math.floor((long - 1) / step));
  const gap = broken * clamp(long * 0.3, 14, 96);
  middle(pen, long - 2, rows, gap, thread);
  for (let index = 0; index < count; index += 1) {
    const home = (index - (count - 1) / 2) * step;
    for (const down of [1, -1] as const) {
      const stir = Math.sin(time * 1.7 + index * 1.3 + down) * 0.05;
      const inGap = gap > 0 && Math.abs(home) < gap / 2 + step;
      // The ones at the torn ends are pushed aside and lean over; a few come loose and drift off.
      const near = clamp(1 - (Math.abs(home) - gap / 2) / (step * 3));
      const loose = inGap && chance(index * 3 + down + seed) > 0.72;
      const side = home < 0 ? -1 : 1;
      if (inGap && !loose) continue;
      const x = loose ? home * (1 + broken * 0.2) : home + side * near * broken * 2;
      const y = -down * rows + (loose ? -down * broken * radius * 2.2 : 0);
      const lean = stir + broken * (loose ? (chance(index + down) - 0.5) * 3 : side * down * near * 0.6);
      lipid(pen, { x, y, down, lean }, radius, tail, thread);
    }
  }
  if (gap <= 1) return;
  for (const end of [-gap / 2, gap / 2]) {
    line(
      pen,
      [
        [end, -rows * 0.5],
        [end + (end < 0 ? 5 : -5), 0],
        [end, rows * 0.5],
      ],
      INK,
      1.4,
    );
  }
}

/** A membrane seen very near: a double row of small round heads with their thin tails between. */
export const drawSkin: DrawPiece = (pen, look) => along(pen, look, (long, thick) => wall(pen, long, thick, look));
