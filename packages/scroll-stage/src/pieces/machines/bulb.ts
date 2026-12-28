import { line, type Spot } from '../../pen/marks.js';
import { mix, TAU } from '../../pen/numbers.js';
import type { Pen } from '../../pen/pen.js';
import { CREAM, INK, PAPER, YELLOW, YELLOW_LIGHT, YELLOW_RGB } from '../../pen/tones.js';
import type { DrawPiece } from '../look.js';
import { cutColour, edged, RIM } from '../rim.js';

/** The pear of the glass: round above, drawn in to the neck that sits in the cap. */
function globe(pen: Pen, radius: number, middle: number, neck: number, foot: number): void {
  pen.beginPath();
  pen.moveTo(-neck, foot);
  pen.bezierCurveTo(-neck, middle + radius, -radius, middle + radius * 0.7, -radius, middle);
  pen.arc(0, middle, radius, TAU / 2, TAU);
  pen.bezierCurveTo(radius, middle + radius * 0.7, neck, middle + radius, neck, foot);
  pen.closePath();
}

/** The two wires that stand up from the neck, and the coiled filament between them. */
function filament(pen: Pen, radius: number, middle: number, foot: number, lit: number, thread: boolean): void {
  const half = radius * 0.46;
  const wires: readonly (readonly Spot[])[] = [-1, 1].map((way) => [
    [way * radius * 0.16, foot],
    [way * radius * 0.2, middle + radius * 0.55],
    [way * half, middle - radius * 0.08],
  ]);
  for (const stem of wires) line(pen, stem, INK, Math.max(1, radius * 0.04));
  const coil = Array.from({ length: 13 }, (_, index): Spot => {
    const x = -half + (index / 12) * half * 2;
    return [x, middle - radius * 0.08 + (index % 2 === 0 ? 0 : -radius * 0.16)];
  });
  line(pen, coil, INK, Math.max(2, radius * 0.11));
  if (lit <= 0.01) return;
  pen.save();
  pen.fade(lit);
  line(pen, coil, thread ? '#C99A17' : INK, Math.max(2.6, radius * 0.14));
  line(pen, coil, thread ? YELLOW_LIGHT : PAPER, Math.max(1.2, radius * 0.06));
  pen.restore();
}

/** Short strokes of light all round the glass, above and to the sides. */
function rays(pen: Pen, radius: number, middle: number, lit: number): void {
  pen.save();
  pen.fade(lit);
  for (let ray = 0; ray < 7; ray += 1) {
    const angle = TAU * (0.5 + ray / 12);
    const at = (reach: number): Spot => [Math.cos(angle) * reach, middle + Math.sin(angle) * reach];
    const stroke = [at(radius * 1.12), at(radius * 1.3)];
    line(pen, stroke, PAPER, 3.8);
    line(pen, stroke, INK, 1.7);
  }
  pen.restore();
}

/** An electric bulb: glass, filament and the screw cap it stands in. Lit, the glass fills with light. */
export const drawBulb: DrawPiece = (pen, { width, height, time, thread, seed, is }) => {
  const lit = is('lit');
  // Room is left at both sides for the rays.
  const radius = width * 0.37;
  const middle = -height / 2 + radius + width * 0.12;
  const cap = height * 0.22;
  const foot = height / 2 - cap;
  const neck = radius * 0.46;
  const light = thread ? YELLOW : CREAM;
  // The light breathes, as a filament does.
  if (lit > 0.01)
    pen.glow(
      0,
      middle,
      radius * mix(1.9, 2.05, Math.sin(time * 5) * 0.5 + 0.5),
      thread ? YELLOW_RGB : [235, 216, 172],
      0.7 * lit,
    );
  if (lit > 0.01) rays(pen, radius, middle, lit);
  globe(pen, radius, middle, neck, foot);
  // Dark, the glass is a little grey.
  pen.fill(`rgba(60,56,46,${(0.22 * (1 - lit)).toFixed(3)})`);
  if (lit > 0.01) {
    pen.save();
    pen.fade(0.85 * lit);
    pen.fill(light);
    pen.restore();
  }
  pen.stroke(INK, 3.4);
  globe(pen, radius, middle, neck, foot);
  pen.stroke(PAPER, 1.3);
  filament(pen, radius, middle, foot, lit, thread);
  pen.beginPath();
  pen.arc(0, middle, radius * 0.76, TAU * 0.53, TAU * 0.68);
  pen.stroke(PAPER, Math.min(2.6, radius * 0.09));
  // The cap with its thread, and the contact under it.
  const tip = height / 2 - RIM;
  edged(
    pen,
    [
      [-neck * 1.12, foot],
      [neck * 1.12, foot],
      [neck * 1.04, foot + cap * 0.66],
      [neck * 0.5, tip],
      [-neck * 0.5, tip],
      [-neck * 1.04, foot + cap * 0.66],
    ],
    thread,
    seed,
  );
  for (let turn = 0; turn < 3; turn += 1)
    line(
      pen,
      [
        [-neck * 1.02, foot + cap * (0.16 + turn * 0.19)],
        [neck * 1.02, foot + cap * (0.06 + turn * 0.19)],
      ],
      cutColour(thread),
      Math.min(1.4, cap * 0.07),
    );
};
