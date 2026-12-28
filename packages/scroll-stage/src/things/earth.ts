import { gouge, outline, type Spot } from '../pen/marks.js';
import { series, TAU } from '../pen/numbers.js';
import type { Pen, Rgb } from '../pen/pen.js';
import { INK, PAPER, WARM, WATER, YELLOW, YELLOW_RGB } from '../pen/tones.js';
import { LANDS } from './earth-lands.js';
import type { DrawThing } from './look.js';

const HEART = -65;
const RADIUS = 62;
/** The axis leans, and the globe is seen a little from the north. */
const LEAN = 0.34;
const VIEW = (16 * Math.PI) / 180;
const AIR_RGB: Rgb = [163, 190, 196];

interface Seen {
  readonly x: number;
  readonly y: number;
  /** Positive on the near side of the globe. */
  readonly near: number;
}

/** A place on the globe as it is seen while the Earth has turned `turn` degrees. */
function project(east: number, north: number, turn: number): Seen {
  const lon = ((east - turn) * Math.PI) / 180;
  const lat = (north * Math.PI) / 180;
  const x = Math.cos(lat) * Math.sin(lon);
  const up = Math.cos(VIEW) * Math.sin(lat) - Math.sin(VIEW) * Math.cos(lat) * Math.cos(lon);
  const near = Math.sin(VIEW) * Math.sin(lat) + Math.cos(VIEW) * Math.cos(lat) * Math.cos(lon);
  return { x: x * RADIUS, y: -up * RADIUS, near };
}

/** The outline of one land as it shows now; what has gone round the back is held at the edge of the globe. */
function coast(land: (typeof LANDS)[number], turn: number): readonly Spot[] | null {
  let visible = false;
  const spots: Spot[] = [];
  land.forEach(([east, north], index) => {
    const [nextEast, nextNorth] = land[(index + 1) % land.length] ?? [east, north];
    const span = ((nextEast - east + 540) % 360) - 180;
    for (let step = 0; step < 4; step += 1) {
      const seen = project(east + (span * step) / 4, north + ((nextNorth - north) * step) / 4, turn);
      if (seen.near > 0) visible = true;
      const hold = seen.near > 0 ? 1 : RADIUS / (Math.hypot(seen.x, seen.y) || 1);
      spots.push([seen.x * hold, seen.y * hold]);
    }
  });
  return visible ? spots : null;
}

function lands(pen: Pen, turn: number, fill: string): void {
  LANDS.forEach((land, index) => {
    const spots = coast(land, turn);
    if (spots === null) return;
    outline(pen, spots, 0.5, index + 1);
    pen.stroke(INK, 1.6);
    pen.fill(fill);
  });
  // Cuts that ride on the land: hills and forests, turning with it.
  const next = series(77);
  pen.beginPath();
  for (let index = 0; index < 130; index += 1) {
    const east = next() * 360 - 180;
    const north = next() * 130 - 58;
    const long = 3 + next() * 6;
    const seen = project(east, north, turn);
    if (seen.near > 0.25) gouge(pen, seen.x - long / 2, seen.y, long * seen.near, 0.55, (next() - 0.5) * 0.5);
  }
  pen.fill(fill === INK ? WARM[2] : INK);
}

/** Bands of weather, a little quicker than the ground under them. */
function weather(pen: Pen, turn: number): void {
  const next = series(19);
  pen.beginPath();
  for (let index = 0; index < 64; index += 1) {
    const band = [44, 8, -38, -55, 58][index % 5] ?? 0;
    const east = next() * 360;
    const north = band + (next() - 0.5) * 14;
    const long = 8 + next() * 17;
    const seen = project(east, north, turn * 1.25);
    if (seen.near > 0.15) {
      gouge(pen, seen.x - (long * seen.near) / 2, seen.y, long * seen.near, 1.2 + next() * 1.4, (next() - 0.5) * 0.5);
    }
  }
  pen.fill(PAPER);
}

/** The Earth from far off, turning on its tilted axis. */
export const earth: DrawThing = (pen, look) => {
  const { time, thread } = look;
  const turn = 28 + time * 7;
  pen.save();
  pen.translate(0, HEART);
  pen.glow(0, 0, RADIUS * 1.45, thread ? YELLOW_RGB : AIR_RGB, thread ? 0.75 : 0.6);
  pen.beginPath();
  pen.arc(0, 0, RADIUS, 0, TAU);
  pen.stroke(INK, 2.6);
  pen.fill(WATER);
  pen.save();
  pen.beginPath();
  pen.arc(0, 0, RADIUS, 0, TAU);
  pen.clip();
  pen.rotate(LEAN);
  // The swell of the oceans.
  pen.beginPath();
  for (let row = -6; row <= 6; row += 1) gouge(pen, -46 + (row % 3) * 12, row * 9.4, 66 - Math.abs(row) * 4, 0.8, 0.02);
  pen.fill('#8C9C9C');
  lands(pen, turn, thread ? YELLOW : INK);
  weather(pen, turn);
  pen.rotate(-LEAN);
  // Night on the side turned from the sun.
  pen.save();
  pen.fade(0.5);
  pen.beginPath();
  pen.moveTo(0, -RADIUS - 2);
  pen.arc(0, 0, RADIUS + 2, -Math.PI / 2, Math.PI / 2);
  pen.bezierCurveTo(RADIUS * 0.62, RADIUS * 0.8, RADIUS * 0.62, -RADIUS * 0.8, 0, -RADIUS - 2);
  pen.fill(INK);
  pen.restore();
  pen.restore();
  pen.beginPath();
  pen.arc(0, 0, RADIUS - 1.6, Math.PI * 0.72, Math.PI * 1.62);
  pen.stroke(PAPER, 1.3);
  pen.restore();
};
