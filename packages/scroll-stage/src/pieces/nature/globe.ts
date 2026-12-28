import { gouge, outline, type Spot } from '../../pen/marks.js';
import { chance, clamp, mix, TAU } from '../../pen/numbers.js';
import type { Pen } from '../../pen/pen.js';
import { CREAM, INK, PAPER, WATER, YELLOW } from '../../pen/tones.js';
import { LANDS } from '../../things/earth-lands.js';
import type { DrawPiece, PieceLook } from '../look.js';
import { disc, inked } from './edge.js';

/** The Earth is seen a little from the north. */
const VIEW = (18 * Math.PI) / 180;

/** A place on the globe as it shows while the Earth has turned `turn` degrees; what is behind is held at the rim. */
function seen(east: number, north: number, turn: number, radius: number): { at: Spot; near: number } {
  const lon = ((east - turn) * Math.PI) / 180;
  const lat = (north * Math.PI) / 180;
  const x = Math.cos(lat) * Math.sin(lon);
  const up = Math.cos(VIEW) * Math.sin(lat) - Math.sin(VIEW) * Math.cos(lat) * Math.cos(lon);
  const near = Math.sin(VIEW) * Math.sin(lat) + Math.cos(VIEW) * Math.cos(lat) * Math.cos(lon);
  const hold = near > 0 ? 1 : 1 / (Math.hypot(x, up) || 1);
  return { at: [x * radius * hold, -up * radius * hold], near };
}

/** The lands, cut into the dark ball. */
function lands(pen: Pen, turn: number, radius: number, colour: string): void {
  LANDS.forEach((land, index) => {
    const spots: Spot[] = [];
    let shows = false;
    land.forEach(([east, north], at) => {
      const [nextEast, nextNorth] = land[(at + 1) % land.length] ?? [east, north];
      const span = ((nextEast - east + 540) % 360) - 180;
      for (let step = 0; step < 3; step += 1) {
        const spot = seen(east + (span * step) / 3, north + ((nextNorth - north) * step) / 3, turn, radius);
        shows ||= spot.near > 0;
        spots.push(spot.at);
      }
    });
    if (!shows) return;
    outline(pen, spots, 0.4, index + 1);
    pen.fill(colour);
  });
}

/** The ball of rock: lands, a few hill cuts, and its rim. */
function earth(pen: Pen, radius: number, { time, thread }: PieceLook): void {
  const turn = 24 + time * 4;
  disc(pen, 0, 0, radius, thread ? YELLOW : INK);
  pen.save();
  pen.beginPath();
  pen.arc(0, 0, radius - 0.6, 0, TAU);
  pen.clip();
  lands(pen, turn, radius, thread ? INK : CREAM);
  const cuts = Math.round(clamp(radius * 0.9, 8, 70));
  pen.beginPath();
  for (let index = 0; index < cuts; index += 1) {
    const spot = seen(chance(index) * 360 - 180, chance(index + 50) * 130 - 58, turn, radius);
    if (spot.near > 0.3)
      gouge(pen, spot.at[0] - 2.5, spot.at[1], 5 * spot.near + 1, 0.6, (chance(index + 9) - 0.5) * 0.5);
  }
  pen.fill(thread ? YELLOW : INK);
  pen.restore();
  // Light falls from the upper left.
  pen.beginPath();
  pen.arc(0, 0, radius - 2.4, Math.PI * 0.95, Math.PI * 1.55);
  pen.stroke(PAPER, 1.4);
}

/** The coat of water: round about the Earth, or drawn out to the left and to the right. */
function sea(pen: Pen, wide: number, high: number, earthRadius: number, time: number): void {
  pen.beginPath();
  pen.ellipse(0, 0, wide, high, 0, 0, TAU);
  inked(pen, 2.4);
  pen.fill(WATER);
  // Swell lines that follow the shape of the water, in the room between the Earth and the surface.
  for (const [share, colour] of [
    [0.34, INK],
    [0.68, PAPER],
  ] as const) {
    const rx = mix(earthRadius, wide, share);
    const ry = mix(earthRadius, high, share);
    const count = Math.round(clamp((rx + ry) / 17, 6, 16));
    pen.beginPath();
    for (let index = 0; index < count; index += 1) {
      const from = (index / count) * TAU + share * 3 + Math.sin(time * 0.5 + index) * 0.05;
      const to = from + (TAU / count) * 0.55;
      const middle = (from + to) / 2;
      pen.moveTo(Math.cos(from) * rx, Math.sin(from) * ry);
      pen.quadraticCurveTo(
        Math.cos(middle) * rx * 1.04,
        Math.sin(middle) * ry * 1.04,
        Math.cos(to) * rx,
        Math.sin(to) * ry,
      );
    }
    pen.stroke(colour, 1.1);
  }
}

/** The Earth under its sea. Stretched, the water bulges to both sides and the Earth stays round. */
export const drawGlobe: DrawPiece = (pen, look) => {
  const { width, height, time, is } = look;
  const stretched = is('stretched');
  const radius = height * 0.34;
  const wide = mix(height * 0.47, width / 2 - 2.4, stretched);
  const high = mix(height * 0.47, height * 0.39, stretched);
  sea(pen, wide, high, radius, time);
  earth(pen, radius, look);
};
