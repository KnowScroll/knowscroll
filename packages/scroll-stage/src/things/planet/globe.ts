import { TAU } from '../../pen/numbers.js';
import type { Pen } from '../../pen/pen.js';
import { INK, PAPER, YELLOW } from '../../pen/tones.js';

export interface Patch {
  readonly x: number;
  readonly y: number;
  /** How much it is narrowed by the curve of the globe, 1 in the middle of the face. */
  readonly narrow: number;
}

/** Where a place at these degrees shows on a globe of this radius; null while it is round the back. */
export function onGlobe(east: number, north: number, radius: number): Patch | null {
  const lon = (east * Math.PI) / 180;
  const lat = (north * Math.PI) / 180;
  const near = Math.cos(lat) * Math.cos(lon);
  if (near < 0.08) return null;
  return {
    x: radius * Math.cos(lat) * Math.sin(lon),
    y: -radius * Math.sin(lat),
    narrow: Math.max(0.2, Math.cos(lon)),
  };
}

export function disc(pen: Pen, radius: number): void {
  pen.beginPath();
  pen.arc(0, 0, radius, 0, TAU);
}

/** The night side and the lit edge: these two make a flat disc into a ball. The edge is yellow on the planet of the story. */
export function shade(pen: Pen, radius: number, thread: boolean): void {
  pen.save();
  disc(pen, radius);
  pen.clip();
  pen.save();
  pen.fade(0.52);
  pen.beginPath();
  pen.moveTo(0, -radius - 2);
  pen.arc(0, 0, radius + 2, -Math.PI / 2, Math.PI / 2);
  pen.bezierCurveTo(radius * 0.6, radius * 0.82, radius * 0.6, -radius * 0.82, 0, -radius - 2);
  pen.fill(INK);
  pen.restore();
  // The cuts of the shadow follow the round of the ball.
  for (const [reach, width] of [
    [0.9, 0.028],
    [0.76, 0.018],
  ] as const) {
    pen.beginPath();
    pen.ellipse(0, 0, radius * reach, radius * reach, 0, -0.9, 0.9);
    pen.stroke(INK, radius * width);
  }
  pen.restore();
  pen.beginPath();
  pen.arc(0, 0, radius - radius * 0.045, Math.PI * 0.7, Math.PI * 1.58);
  pen.stroke(thread ? YELLOW : PAPER, radius * (thread ? 0.09 : 0.032));
}
