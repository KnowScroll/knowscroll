import { curve, gouge, type Spot } from '../../pen/marks.js';
import { chance, series, TAU } from '../../pen/numbers.js';
import type { Pen } from '../../pen/pen.js';
import { CREAM, INK, PAPER, RUST, WARM, WATER } from '../../pen/tones.js';
import { disc, onGlobe } from './globe.js';

export type Surface = (pen: Pen, radius: number, turn: number) => void;

const wrap = (degrees: number): number => ((((degrees + 180) % 360) + 360) % 360) - 180;

function ball(pen: Pen, radius: number, colour: string): void {
  disc(pen, radius);
  pen.fill(colour);
}

/** A crater: a pit with its shadow on the near lip and light on the far one. */
function crater(pen: Pen, x: number, y: number, size: number, narrow: number): void {
  pen.beginPath();
  pen.ellipse(x, y, size * narrow, size, 0, 0, TAU);
  pen.fill(WARM[2]);
  pen.beginPath();
  pen.ellipse(x, y, size * narrow, size, 0, 2.3, 5.2);
  pen.stroke(INK, size * 0.26);
  pen.beginPath();
  pen.ellipse(x, y, size * narrow, size, 0, -0.8, 1.9);
  pen.stroke(PAPER, size * 0.22);
}

export const rocky: Surface = (pen, radius, turn) => {
  ball(pen, radius, WARM[1]);
  const next = series(3);
  for (let index = 0; index < 34; index += 1) {
    // The great ones stand well apart, so that one or two always show.
    const great = index < 5;
    const at = onGlobe(
      wrap((great ? index * 74 : next() * 360) + turn),
      great ? (index % 3) * 34 - 34 : next() * 140 - 70,
      radius,
    );
    const size = radius * (great ? 0.15 + next() * 0.08 : 0.025 + next() * 0.05);
    if (at !== null) crater(pen, at.x, at.y, size, at.narrow);
  }
  pen.beginPath();
  for (let index = 0; index < 60; index += 1) {
    const at = onGlobe(wrap(next() * 360 + turn), next() * 150 - 75, radius);
    if (at !== null) gouge(pen, at.x, at.y, radius * 0.09 * at.narrow, radius * 0.011, next() - 0.5);
  }
  pen.fill(WARM[3]);
};

/** A band of cloud right across the globe, its edges ruffled. */
function band(pen: Pen, radius: number, top: number, high: number, colour: string, phase: number): void {
  const edge: Spot[] = [];
  for (let step = 0; step <= 12; step += 1) {
    const x = -radius * 1.1 + step * radius * 0.183;
    edge.push([x, (top + Math.sin(step * 1.7 + phase) * 0.025) * radius + Math.cos(step * 0.26 - 1.6) * radius * 0.05]);
  }
  for (let step = 12; step >= 0; step -= 1) {
    const x = -radius * 1.1 + step * radius * 0.183;
    edge.push([
      x,
      (top + high + Math.sin(step * 2.1 + phase) * 0.02) * radius + Math.cos(step * 0.26 - 1.6) * radius * 0.05,
    ]);
  }
  curve(pen, edge);
  pen.fill(colour);
}

export const gas: Surface = (pen, radius, turn) => {
  ball(pen, radius, CREAM);
  const phase = turn * 0.05;
  for (const [top, high, colour] of [
    [-0.9, 0.16, WARM[2]],
    [-0.62, 0.12, WARM[0]],
    [-0.38, 0.2, RUST],
    [-0.08, 0.08, WARM[0]],
    [0.12, 0.22, WARM[2]],
    [0.46, 0.1, RUST],
    [0.66, 0.3, WARM[1]],
  ] as const) {
    band(pen, radius, top, high, colour, phase + top * 9);
  }
  pen.beginPath();
  for (let line = 0; line < 26; line += 1) {
    const x = ((chance(line) * 2.4 + turn * 0.004) % 2.4) - 1.2;
    gouge(
      pen,
      x * radius,
      (-0.86 + line * 0.068) * radius,
      radius * (0.2 + chance(line + 7) * 0.4),
      radius * 0.012,
      0.02,
    );
  }
  pen.fill(INK);
  // The great storm, carried round with the clouds.
  const spot = onGlobe(wrap(turn - 40), -20, radius);
  if (spot !== null) {
    for (const [scale, colour] of [
      [1.28, PAPER],
      [1, INK],
      [0.8, RUST],
      [0.36, CREAM],
    ] as const) {
      pen.beginPath();
      pen.ellipse(spot.x, spot.y, radius * 0.22 * scale * spot.narrow, radius * 0.135 * scale, 0, 0, TAU);
      pen.fill(colour);
    }
  }
};

/** A line from one place on the globe to another, broken into a zigzag; only the part on the near side is drawn. */
function fissure(pen: Pen, radius: number, [east, north]: Spot, [toEast, toNorth]: Spot, jag: number): void {
  pen.beginPath();
  let drawing = false;
  for (let step = 0; step <= 9; step += 1) {
    const share = step / 9;
    // Broken by chance, or it would read as a saw and not a crack.
    const off = step === 0 || step === 9 ? 0 : (chance(step * 13 + Math.abs(north) + jag * 7) - 0.5) * jag * 1.7;
    const at = onGlobe(
      wrap(east + (toEast - east) * share + off),
      north + (toNorth - north) * share - off * 0.6,
      radius,
    );
    if (at === null) drawing = false;
    else if (drawing) pen.lineTo(at.x, at.y);
    else {
      pen.moveTo(at.x, at.y);
      drawing = true;
    }
  }
}

/** A cap of ice at a pole, with a ragged edge. */
function cap(pen: Pen, radius: number, pole: -1 | 1, depth: number): void {
  const edge: Spot[] = Array.from({ length: 13 }, (_, step): Spot => {
    const x = -radius + (step * radius) / 6;
    const rag = (chance(step * 5 + depth * 90) - 0.5) * 0.11 * radius;
    return [x, pole * radius * (1 - depth) - pole * Math.sin((step / 12) * Math.PI) * radius * 0.07 + rag];
  });
  pen.beginPath();
  edge.forEach((spot, index) => (index === 0 ? pen.moveTo(...spot) : pen.lineTo(...spot)));
  pen.lineTo(radius, pole * radius * 1.2);
  pen.lineTo(-radius, pole * radius * 1.2);
  pen.closePath();
  pen.fill(PAPER);
}

export const ice: Surface = (pen, radius, turn) => {
  ball(pen, radius, PAPER);
  pen.save();
  pen.fade(0.34);
  ball(pen, radius, WATER);
  pen.restore();
  // The frozen sea is broken into plates: long fissures cross it every way.
  const next = series(14);
  for (let crack = 0; crack < 52; crack += 1) {
    const from: Spot = [next() * 360 + turn, next() * 120 - 60];
    const to: Spot = [from[0] + next() * 110 - 55, from[1] + next() * 80 - 40];
    fissure(pen, radius, from, to, 3 + next() * 4);
    if (crack % 4 === 0) {
      pen.stroke(WATER, radius * 0.075);
      pen.stroke(INK, radius * 0.022);
    } else pen.stroke(crack % 2 === 0 ? INK : WATER, radius * (crack % 2 === 0 ? 0.012 : 0.028));
  }
  cap(pen, radius, -1, 0.34);
  cap(pen, radius, 1, 0.24);
};

export const red: Surface = (pen, radius, turn) => {
  ball(pen, radius, RUST);
  const next = series(27);
  // Dark plains.
  pen.save();
  pen.fade(0.55);
  for (let plain = 0; plain < 11; plain += 1) {
    const at = onGlobe(wrap(next() * 360 + turn), next() * 90 - 50, radius);
    const size = radius * (0.12 + next() * 0.16);
    if (at === null) continue;
    curve(
      pen,
      Array.from({ length: 7 }, (_, index): Spot => {
        const angle = (index / 7) * TAU;
        const reach = size * (0.5 + chance(plain * 7 + index));
        return [at.x + Math.cos(angle) * reach * at.narrow, at.y + Math.sin(angle) * reach * 0.6];
      }),
    );
    pen.fill(WARM[3]);
  }
  pen.restore();
  // The great canyon that scars it, with its side gullies.
  const canyon: Spot = [wrap(turn - 56), -6];
  fissure(pen, radius, canyon, [canyon[0] + 96, -14], 2.6);
  pen.stroke(INK, radius * 0.055);
  for (let gully = 0; gully < 6; gully += 1) {
    const from: Spot = [canyon[0] + 10 + gully * 15, -8 - gully];
    fissure(pen, radius, from, [from[0] + 9, from[1] + (gully % 2 === 0 ? 17 : -15)], 1.8);
    pen.stroke(INK, radius * 0.018);
  }
  for (let pit = 0; pit < 16; pit += 1) {
    const at = onGlobe(wrap(next() * 360 + turn), next() * 110 - 55, radius);
    const size = radius * (0.022 + next() * 0.038);
    if (at === null) continue;
    pen.beginPath();
    pen.ellipse(at.x, at.y, size * at.narrow, size, 0, 2.3, 5.4);
    pen.stroke(INK, size * 0.55);
    pen.beginPath();
    pen.ellipse(at.x, at.y, size * at.narrow, size, 0, -0.7, 1.9);
    pen.stroke(CREAM, size * 0.4);
  }
  cap(pen, radius, -1, 0.2);
};

/** The quiet bands of the ringed giant. */
export const banded: Surface = (pen, radius, turn) => {
  ball(pen, radius, CREAM);
  for (const [top, high, colour] of [
    [-0.92, 0.22, WARM[1]],
    [-0.5, 0.12, WARM[0]],
    [-0.2, 0.2, PAPER],
    [0.14, 0.1, WARM[1]],
    [0.44, 0.18, WARM[0]],
    [0.76, 0.3, WARM[2]],
  ] as const) {
    band(pen, radius, top, high, colour, turn * 0.05 + top * 7);
  }
};
