import { chance, clamp, TAU } from '../../pen/numbers.js';
import type { Pen, Rgb } from '../../pen/pen.js';
import { CREAM, INK, YELLOW, YELLOW_RGB } from '../../pen/tones.js';
import type { DrawPiece } from '../look.js';
import { disc, inked } from './edge.js';

const PALE_RGB: Rgb = [242, 232, 208];

/** The rays: a long straight one and a short one that licks to the side, turn and turn about. */
function rays(pen: Pen, inner: number, outer: number, turn: number): void {
  const count = Math.round(clamp(inner / 3.2, 8, 18));
  pen.beginPath();
  for (let index = 0; index < count * 2; index += 1) {
    const angle = (index / (count * 2)) * TAU + turn;
    const straight = index % 2 === 0;
    const reach = straight ? outer : inner + (outer - inner) * 0.62;
    const half = (TAU / count) * (straight ? 0.17 : 0.2);
    const bend = straight ? 0 : half * 1.5;
    const at = (away: number, side: number): [number, number] => [
      Math.cos(angle + side) * away,
      Math.sin(angle + side) * away,
    ];
    pen.moveTo(...at(inner, -half));
    pen.quadraticCurveTo(...at((inner + reach) / 2, -bend * 0.6), ...at(reach, bend * 0.5));
    pen.quadraticCurveTo(...at((inner + reach) / 2, bend * 0.9), ...at(inner, half));
    pen.closePath();
  }
}

/** The Sun: a bright ball in a crown of rays that turns slowly. */
export const drawSun: DrawPiece = (pen, { width, time, thread }) => {
  const outer = width / 2 - 2;
  const radius = outer * 0.56;
  const colour = thread ? YELLOW : CREAM;
  pen.glow(0, 0, outer * 1.25, thread ? YELLOW_RGB : PALE_RGB, thread ? 0.7 : 0.55);
  rays(pen, radius + Math.max(2.4, radius * 0.09), outer, time * 0.05);
  inked(pen, 2);
  pen.fill(colour);
  disc(pen, 0, 0, radius, colour, 2.2);
  // Broken rings cut into the face of it, and the grain of its fire.
  for (const [share, from] of [
    [0.78, 0.4],
    [0.56, 2.6],
    [0.32, 4.4],
  ] as const) {
    pen.beginPath();
    pen.arc(0, 0, radius * share, from, from + 4.4);
    pen.stroke(INK, 0.9, [7, 4, 3, 4]);
  }
  const specks = Math.round(clamp(radius / 5, 3, 14));
  for (let index = 0; index < specks; index += 1) {
    const angle = chance(index) * TAU;
    const reach = Math.sqrt(chance(index + 20)) * radius * 0.82;
    pen.beginPath();
    pen.arc(Math.cos(angle) * reach, Math.sin(angle) * reach, 0.8 + chance(index + 9), 0, TAU);
    pen.fill(INK);
  }
};
