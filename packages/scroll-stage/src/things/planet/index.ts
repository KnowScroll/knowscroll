import { clamp, mix } from '../../pen/numbers.js';
import type { Pen } from '../../pen/pen.js';
import { CREAM, INK, PAPER, WARM, YELLOW, YELLOW_RGB } from '../../pen/tones.js';
import type { DrawThing, Look } from '../look.js';
import { disc, shade } from './globe.js';
import { banded, gas, ice, red, rocky, type Surface } from './surfaces.js';

const SURFACES: Readonly<Record<string, Surface>> = { rocky, gas, ringed: banded, ice, red };

/** One half of the rings: the far half passes behind the planet, the near half before it. */
function rings(pen: Pen, radius: number, near: boolean, thread: boolean): void {
  const from = near ? 0 : Math.PI;
  const band = (reach: number, width: number, colour: string): void => {
    pen.beginPath();
    pen.ellipse(0, 0, radius * reach, radius * reach * 0.3, 0, from, from + Math.PI);
    pen.stroke(colour, radius * width);
  };
  band(1.53, 0.44, INK);
  band(1.44, 0.2, thread ? YELLOW : PAPER);
  band(1.66, 0.11, thread ? YELLOW : CREAM);
  band(1.4, 0.03, WARM[2]);
  band(1.24, 0.07, WARM[0]);
}

function planetAt(pen: Pen, name: string, radius: number, look: Look, turn: number): void {
  const surface = SURFACES[name] ?? rocky;
  const ringed = name === 'ringed';
  if (look.thread) pen.glow(0, 0, radius * (ringed ? 2.1 : 1.55), YELLOW_RGB, 0.7);
  pen.save();
  if (ringed) {
    pen.rotate(-0.36);
    rings(pen, radius, false, look.thread);
  }
  disc(pen, radius);
  pen.stroke(INK, radius * 0.07);
  pen.save();
  disc(pen, radius);
  pen.clip();
  surface(pen, radius, turn);
  pen.restore();
  shade(pen, radius, look.thread);
  if (ringed) {
    rings(pen, radius, true, look.thread);
    // The shadow of the rings lies across the ball.
    pen.beginPath();
    pen.ellipse(0, -radius * 0.05, radius * 0.98, radius * 0.26, 0, 0.15, Math.PI - 0.15);
    pen.stroke(INK, radius * 0.05);
  }
  pen.restore();
}

/** Where each of a family of planets hangs, and how large it is beside the others. */
const FAMILY: readonly (readonly [x: number, y: number, size: number])[] = [
  [-23, -38, 1],
  [28, -80, 0.8],
  [30, -26, 0.66],
  [-27, -88, 0.56],
  [8, -58, 0.38],
  [-6, -8, 0.3],
];

/** A planet of one of five kinds, or up to six of a kind, turning. */
export const planet: DrawThing = (pen, look) => {
  const count = clamp(look.count, 1, FAMILY.length);
  const name = look.look === '' ? 'rocky' : look.look;
  const alone = name === 'ringed' ? 31 : 51;
  const spread = clamp(count - 1);
  FAMILY.slice(0, Math.ceil(count)).forEach(([x, y, size], index) => {
    const grown = clamp(count - index);
    const radius = alone * mix(1, size * 0.52, spread) * grown;
    if (radius < 0.5) return;
    pen.save();
    pen.translate(x * spread, mix(-55, y, spread) + Math.sin(look.time * 0.6 + index * 2) * 1.2);
    // Each of a family is turned its own way, or they would be copies.
    planetAt(pen, name, radius, look, look.time * 9 + index * 97 + 20);
    pen.restore();
  });
};
