import { chance, clamp, mix } from '../../pen/numbers.js';
import type { Pen } from '../../pen/pen.js';
import { CREAM, INK, PAPER, YELLOW, YELLOW_RGB } from '../../pen/tones.js';
import type { DrawPiece, PieceLook } from '../look.js';
import { inked } from './edge.js';

/** Half the height of the beam at a share of its way from the left edge. */
const halfAt = (share: number, height: number): number => mix(Math.max(3, height * 0.1), height / 2 - 1.8, share);

function beam(pen: Pen, width: number, height: number, reach: number): void {
  const end = -width / 2 + width * reach;
  pen.beginPath();
  pen.moveTo(-width / 2, -halfAt(0, height));
  pen.lineTo(end, -halfAt(reach, height));
  pen.lineTo(end, halfAt(reach, height));
  pen.lineTo(-width / 2, halfAt(0, height));
  pen.closePath();
}

/** The rays inside the beam, broken into dashes that run away from the source. */
function rays(pen: Pen, { width, height, time, seed }: PieceLook): void {
  const count = Math.round(clamp(height / 16, 3, 9));
  pen.beginPath();
  for (let ray = 0; ray < count; ray += 1) {
    const lane = ((ray + 0.5) / count) * 2 - 1;
    let along = (((time * 0.35 + chance(ray + seed)) % 1) + 1) % 1;
    along *= 0.3;
    while (along < 0.96) {
      const to = Math.min(0.98, along + 0.14 + chance(ray * 7 + along * 10) * 0.08);
      pen.moveTo(-width / 2 + width * along, lane * halfAt(along, height) * 0.82);
      pen.lineTo(-width / 2 + width * to, lane * halfAt(to, height) * 0.82);
      along = to + 0.07;
    }
  }
  pen.stroke(INK, 1.1);
}

/** The two edges of the beam, from the source outwards. */
function edges(pen: Pen, { width, height }: PieceLook): void {
  pen.beginPath();
  for (const side of [-1, 1]) {
    pen.moveTo(-width / 2 + 1, side * halfAt(0, height));
    pen.lineTo(width / 2 - 1, side * halfAt(1, height));
  }
}

/** A beam of light from the left edge of its box, wider to the right. Dark, only the faint way of it is left. */
export const drawLight: DrawPiece = (pen, look) => {
  const { width, height, thread } = look;
  const shining = 1 - look.is('dark');
  if (thread) pen.glow(-width / 2 + 4, 0, Math.max(height, width * 0.4), YELLOW_RGB, 0.3 + 0.3 * shining);
  if (shining > 0.01) {
    // Laid in three washes, each shorter than the last, so that it is brightest at the source.
    for (const reach of [1, 0.66, 0.34]) {
      pen.save();
      pen.fade(0.34 * shining);
      beam(pen, width, height, reach);
      pen.fill(thread ? YELLOW : PAPER);
      pen.restore();
    }
    pen.save();
    pen.fade(shining);
    edges(pen, look);
    inked(pen, 1.6);
    rays(pen, look);
    pen.restore();
  }
  if (shining < 0.99) {
    pen.save();
    pen.fade((1 - shining) * 0.75);
    edges(pen, look);
    pen.stroke(thread ? INK : PAPER, 3.6, [6, 7]);
    pen.stroke(thread ? YELLOW : INK, 1.4, [6, 7]);
    pen.restore();
  }
  // The mouth it comes from.
  pen.beginPath();
  pen.moveTo(-width / 2 + 1.6, -halfAt(0, height) - 2);
  pen.lineTo(-width / 2 + 1.6, halfAt(0, height) + 2);
  inked(pen, 3, thread ? YELLOW : shining > 0.5 ? CREAM : INK, thread || shining > 0.5 ? INK : PAPER);
};
