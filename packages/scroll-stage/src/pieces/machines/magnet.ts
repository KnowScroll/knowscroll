import { line, shape, type Spot } from '../../pen/marks.js';
import { TAU } from '../../pen/numbers.js';
import type { Pen } from '../../pen/pen.js';
import { INK, PAPER, YELLOW_RGB } from '../../pen/tones.js';
import type { DrawPiece } from '../look.js';
import { cutColour, edged, RIM } from '../rim.js';
import { pierced, rimColour } from './metal.js';

/** The lines of its pull, from one end round below to the other, their dashes creeping along. */
function pull(pen: Pen, size: number, from: number, time: number, thread: boolean): void {
  const inner = size * 0.16;
  const outer = size * 0.37;
  for (const [index, depth] of [0.09, 0.2, 0.31].entries()) {
    const spread = inner + (outer - inner) * (index / 2);
    const low = from + size * depth * 1.25;
    for (const [colour, width] of [
      [PAPER, 3.6],
      [INK, 1.4],
    ] as const) {
      pen.beginPath();
      pen.moveTo(-spread, from + 2);
      pen.bezierCurveTo(-spread * 1.15, low, spread * 1.15, low, spread, from + 2);
      // Each dash of the dark stroke lies in the middle of a pale one.
      pen.stroke(thread && width < 2 ? '#C99A17' : colour, width, [5, 5 + Math.sin(time * 1.4 + index) * 0.8]);
    }
  }
}

/** A horseshoe magnet with its ends down and pale at the poles. On, it shows its pull. */
export const drawMagnet: DrawPiece = (pen, { width, time, thread, seed, is }) => {
  const size = width;
  const on = is('on');
  const outer = size * 0.42;
  const inner = size * 0.17;
  const bend = -size / 2 + outer + RIM;
  const foot = bend + size * 0.2;
  if (thread && on > 0.01) pen.glow(0, foot, size * 0.5, YELLOW_RGB, 0.35 * on);
  if (on > 0.01) {
    pen.save();
    pen.fade(on);
    pull(pen, size, foot, time, thread);
    pen.restore();
  }
  const arc = (radius: number, from: number, to: number): readonly Spot[] =>
    Array.from({ length: 21 }, (_, step): Spot => {
      const angle = from + ((to - from) * step) / 20;
      return [Math.cos(angle) * radius, bend + Math.sin(angle) * radius];
    });
  const horseshoe: readonly Spot[] = [
    [-outer, foot],
    ...arc(outer, TAU / 2, TAU),
    [outer, foot],
    [inner, foot],
    ...arc(inner, TAU, TAU / 2),
    [-inner, foot],
  ];
  pierced(pen, horseshoe, [], thread);
  for (const side of [-1, 1]) {
    const [near, far] = [side * inner, side * outer];
    const tip: readonly Spot[] = [
      [near, foot - size * 0.12],
      [far, foot - size * 0.12],
      [far, foot],
      [near, foot],
    ];
    if (thread) edged(pen, tip, false, seed);
    shape(pen, tip, PAPER, 0.2, seed);
    line(pen, [...tip, tip[0]!], thread ? INK : rimColour(false), 1.2);
  }
  // Light runs round the back of the bend.
  const ink = cutColour(thread);
  pen.beginPath();
  pen.arc(0, bend, (outer + inner) / 2 + size * 0.06, TAU * 0.53, TAU * 0.74);
  pen.stroke(ink, Math.min(2.4, size * 0.025));
  line(
    pen,
    [
      [-outer + size * 0.06, bend + 2],
      [-outer + size * 0.06, foot - size * 0.15],
    ],
    ink,
    Math.min(1.6, size * 0.018),
  );
};
