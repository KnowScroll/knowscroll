import { chance, clamp, series, TAU } from './numbers.js';
import type { Pen } from './pen.js';

/**
 * The marks of the linocut: outlines that wobble as if cut by hand, and gouges, the thin pale cuts that turn a black shape into a
 * thing. Every drawing is made of these.
 */
export type Spot = readonly [x: number, y: number];

/** Traces a straight-edged outline whose edges wobble by up to `wobble`. */
export function outline(pen: Pen, spots: readonly Spot[], wobble = 0.5, seed = 1): void {
  const next = series(Math.trunc(seed * 7919));
  pen.beginPath();
  spots.forEach((from, index) => {
    const to = spots[(index + 1) % spots.length] ?? from;
    const dx = to[0] - from[0];
    const dy = to[1] - from[1];
    const length = Math.hypot(dx, dy) || 1;
    const steps = Math.max(1, Math.round(length / 9));
    for (let step = 0; step < steps; step += 1) {
      const share = step / steps;
      const off = (next() - 0.5) * 2 * wobble;
      const x = from[0] + dx * share - (dy / length) * off;
      const y = from[1] + dy * share + (dx / length) * off;
      if (index === 0 && step === 0) pen.moveTo(x, y);
      else pen.lineTo(x, y);
    }
  });
  pen.closePath();
}

export function shape(pen: Pen, spots: readonly Spot[], colour: string, wobble = 0.5, seed = 1): void {
  outline(pen, spots, wobble, seed);
  pen.fill(colour);
}

export function box(pen: Pen, x: number, y: number, width: number, height: number, colour: string, wobble = 0.4): void {
  shape(
    pen,
    [
      [x, y],
      [x + width, y],
      [x + width, y + height],
      [x, y + height],
    ],
    colour,
    wobble,
    1 + x * 3 + y,
  );
}

/** Traces a round line through all spots; closed unless told otherwise. */
export function curve(pen: Pen, spots: readonly Spot[], closed = true): void {
  const count = spots.length;
  const at = (index: number): Spot =>
    (closed ? spots[(index + count) % count] : spots[clamp(index, 0, count - 1)]) ?? [0, 0];
  pen.beginPath();
  pen.moveTo(...at(0));
  for (let index = 0; index < (closed ? count : count - 1); index += 1) {
    const before = at(index - 1);
    const from = at(index);
    const to = at(index + 1);
    const after = at(index + 2);
    pen.bezierCurveTo(
      from[0] + (to[0] - before[0]) / 6,
      from[1] + (to[1] - before[1]) / 6,
      to[0] - (after[0] - from[0]) / 6,
      to[1] - (after[1] - from[1]) / 6,
      to[0],
      to[1],
    );
  }
  if (closed) pen.closePath();
}

export function blob(pen: Pen, spots: readonly Spot[], colour: string): void {
  curve(pen, spots);
  pen.fill(colour);
}

/** Adds one gouge to the current path: a sliver that is widest in its middle. */
export function gouge(pen: Pen, x: number, y: number, length: number, width: number, angle = 0): void {
  const dx = Math.cos(angle) * length;
  const dy = Math.sin(angle) * length;
  const nx = -Math.sin(angle) * width;
  const ny = Math.cos(angle) * width;
  pen.moveTo(x, y);
  pen.quadraticCurveTo(x + dx * 0.45 + nx, y + dy * 0.45 + ny, x + dx, y + dy);
  pen.quadraticCurveTo(x + dx * 0.55 - nx, y + dy * 0.55 - ny, x, y);
}

export type Gouge = readonly [x: number, y: number, length: number, width: number, angle?: number];

/** Cuts several gouges in one colour. */
export function cuts(pen: Pen, colour: string, gouges: readonly Gouge[]): void {
  pen.beginPath();
  for (const [x, y, length, width, angle] of gouges) gouge(pen, x, y, length, width, angle);
  pen.fill(colour);
}

/** An arm, a leg, a branch: a stroke that gets thinner, with round ends. */
export function limb(pen: Pen, from: Spot, to: Spot, startWidth: number, endWidth: number, colour: string): void {
  const length = Math.hypot(to[0] - from[0], to[1] - from[1]) || 1;
  const nx = -(to[1] - from[1]) / length / 2;
  const ny = (to[0] - from[0]) / length / 2;
  pen.beginPath();
  pen.moveTo(from[0] + nx * startWidth, from[1] + ny * startWidth);
  pen.lineTo(to[0] + nx * endWidth, to[1] + ny * endWidth);
  pen.lineTo(to[0] - nx * endWidth, to[1] - ny * endWidth);
  pen.lineTo(from[0] - nx * startWidth, from[1] - ny * startWidth);
  pen.closePath();
  pen.fill(colour);
  dot(pen, from[0], from[1], startWidth / 2, colour);
  dot(pen, to[0], to[1], endWidth / 2, colour);
}

export function dot(pen: Pen, x: number, y: number, radius: number, colour: string): void {
  pen.beginPath();
  pen.arc(x, y, radius, 0, TAU);
  pen.fill(colour);
}

export function ring(pen: Pen, x: number, y: number, radius: number, width: number, colour: string): void {
  pen.beginPath();
  pen.arc(x, y, radius, 0, TAU);
  pen.stroke(colour, width);
}

/** A line with straight pieces and round ends. */
export function line(pen: Pen, spots: readonly Spot[], colour: string, width: number, dash?: readonly number[]): void {
  pen.beginPath();
  spots.forEach((spot, index) => (index === 0 ? pen.moveTo(...spot) : pen.lineTo(...spot)));
  pen.stroke(colour, width, dash);
}

/** Rows of short cuts, like courses of brick. */
export function bricks(
  pen: Pen,
  area: { readonly x: number; readonly y: number; readonly width: number; readonly height: number },
  colour: string,
  count: number,
  seed = 1,
): void {
  const next = series(seed * 13 + 5);
  pen.beginPath();
  for (let index = 0; index < count; index += 1) {
    const x = area.x + next() * (area.width - 6);
    const y = area.y + Math.floor((next() * area.height) / 4) * 4 + 2;
    gouge(pen, x, y, 3 + next() * 4, 0.42);
  }
  pen.fill(colour);
}

/** A window: a pane with a cross in it. `arched` rounds its top. */
export function pane(
  pen: Pen,
  area: { readonly x: number; readonly y: number; readonly width: number; readonly height: number },
  colour: string,
  options: { readonly arched?: boolean; readonly bars?: string } = {},
): void {
  const { x, y, width, height } = area;
  const top: readonly Spot[] = options.arched
    ? [
        [x, y + width * 0.4],
        [x + width * 0.2, y + width * 0.1],
        [x + width * 0.5, y],
        [x + width * 0.8, y + width * 0.1],
        [x + width, y + width * 0.4],
      ]
    : [
        [x, y],
        [x + width, y],
      ];
  shape(pen, [...top, [x + width, y + height], [x, y + height]], colour, 0.25, x * 3 + y);
  if (options.bars === undefined) return;
  box(pen, x + width / 2 - 0.45, y, 0.9, height, options.bars, 0);
  box(pen, x, y + height * 0.46, width, 0.9, options.bars, 0);
}

/** A letter or a word on a sign. */
export function sign(pen: Pen, words: string, x: number, y: number, size: number, colour: string): void {
  pen.text(words, x, y, { size, colour, align: 'center', face: 'display' });
}

/** Smoke: soft round puffs that rise, drift and thin out. `time` moves them. */
export function smoke(
  pen: Pen,
  plume: {
    readonly x: number;
    readonly y: number;
    readonly puffs: number;
    readonly size: number;
    readonly rise: number;
    readonly wind: number;
    readonly seed: number;
    readonly speed?: number;
  },
  time: number,
  colour: string,
  alpha = 1,
): void {
  const { x, y, puffs, size, rise, wind, seed, speed = 0.09 } = plume;
  for (let index = 0; index < puffs; index += 1) {
    const age = (((time * speed + index / puffs + chance(seed)) % 1) + 1) % 1;
    const drift = wind * age * age * 0.7 + wind * age * 0.3 + Math.sin(age * 7 + seed + index) * size * 0.5 * age;
    const height = rise * (1 - (1 - age) * (1 - age));
    const thinning = age > 0.62 ? 1 - ((age - 0.62) / 0.38) ** 2 : 1;
    const radius = size * (0.45 + age * 2.3) * thinning;
    if (radius <= 0.2) continue;
    pen.save();
    pen.fade(alpha * Math.min(1, age * 12));
    pen.translate(x + drift, y - height);
    pen.scale(radius / 38);
    puff(pen, colour, (index + seed) & 1);
    pen.restore();
  }
}

/** One puff of smoke or one tuft of cloud, 76 across, around 0,0. */
export function puff(pen: Pen, colour: string, variant = 0): void {
  pen.sprite(`puff ${colour} ${variant}`, { left: -38, top: -38, width: 76, height: 76 }, 1, (sheet) => {
    const next = series(variant * 7 + 3);
    sheet.beginPath();
    for (let index = 0; index < 11; index += 1) {
      const angle = (index / 11) * TAU;
      const reach = 20 + next() * 5;
      const cx = Math.cos(angle) * reach;
      const cy = Math.sin(angle) * reach * 0.86;
      sheet.moveTo(cx + 13, cy);
      sheet.arc(cx, cy, 9 + next() * 4.5, 0, TAU);
    }
    sheet.moveTo(23, 0);
    sheet.arc(0, 0, 23, 0, TAU);
    sheet.fill(colour);
    for (let index = 0; index < 7; index += 1) {
      const angle = next() * TAU;
      const reach = 8 + next() * 17;
      sheet.beginPath();
      sheet.arc(
        Math.cos(angle) * reach * 0.5,
        Math.sin(angle) * reach * 0.5,
        reach,
        -2.7 + next() * 0.6,
        -1.7 + next() * 0.7,
      );
      sheet.stroke('rgba(242,232,208,.2)', 1.7);
    }
  });
}
