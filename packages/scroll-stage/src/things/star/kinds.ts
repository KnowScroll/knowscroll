import { curve, dot, gouge, line, ring, shape, type Spot } from '../../pen/marks.js';
import { chance, series, TAU } from '../../pen/numbers.js';
import type { Pen } from '../../pen/pen.js';
import { INK, PAPER, WARM } from '../../pen/tones.js';

/** A star at this moment: how far its light reaches, and what colour it burns. */
export interface Burning {
  readonly colour: string;
  readonly time: number;
  /** 1 as ever, 0 drawn right in. */
  readonly reach: number;
}

/** A long sharp ray from the edge of the disc. */
function spike(pen: Pen, angle: number, from: number, to: number, half: number): void {
  const [cos, sin] = [Math.cos(angle), Math.sin(angle)];
  pen.moveTo(cos * from - sin * half, sin * from + cos * half);
  pen.quadraticCurveTo(cos * from * 1.5, sin * from * 1.5, cos * to, sin * to);
  pen.quadraticCurveTo(cos * from * 1.5, sin * from * 1.5, cos * from + sin * half, sin * from - cos * half);
  pen.closePath();
}

function glints(pen: Pen, radius: number, rays: readonly (readonly [number, number, number])[], colour: string): void {
  pen.beginPath();
  for (const [angle, long, half] of rays) spike(pen, angle, radius * 0.7, long, half);
  pen.stroke(INK, 2.2);
  pen.fill(colour);
}

function body(pen: Pen, radius: number, colour: string): void {
  pen.beginPath();
  pen.arc(0, 0, radius, 0, TAU);
  pen.stroke(INK, 2.4);
  pen.fill(colour);
}

/** A star like the sun of another world: four long rays, four shorter, and fine hairs of light between. */
export function yellowStar(pen: Pen, { colour, time, reach }: Burning): void {
  const flicker = (index: number): number => 1 + Math.sin(time * 2.6 + index * 2) * 0.06;
  const radius = 22;
  pen.beginPath();
  for (let hair = 0; hair < 32; hair += 1) {
    if (hair % 4 === 0) continue;
    const angle = (hair / 32) * TAU;
    const long = (10 + chance(hair) * 13) * reach * flicker(hair);
    gouge(pen, Math.cos(angle) * (radius + 3), Math.sin(angle) * (radius + 3), long, 1.1, angle);
  }
  pen.fill(INK);
  glints(
    pen,
    radius,
    Array.from({ length: 8 }, (_, index) => {
      const long = index % 2 === 0 ? 59 : 41;
      return [(index / 8) * TAU - Math.PI / 2, radius + (long - radius) * reach * flicker(index), 7] as const;
    }),
    colour,
  );
  body(pen, radius, colour);
  pen.beginPath();
  pen.arc(0, 0, radius * 0.66, 0.2, 2.3);
  pen.stroke(INK, 0.9);
  const next = series(4);
  for (let grain = 0; grain < 22; grain += 1) {
    const [angle, out] = [next() * TAU, Math.sqrt(next()) * radius * 0.82];
    dot(pen, Math.cos(angle) * out, Math.sin(angle) * out, 0.5 + next() * 0.9, INK);
  }
}

/** Eight points of light round a great star: a round thing with cells and loops and no light is taken for a germ. */
function rays(pen: Pen, radius: number, colour: string, reach: number): void {
  for (let ray = 0; ray < 8; ray += 1) {
    const angle = (ray / 8) * TAU + 0.3;
    const at = (turn: number, out: number): Spot => [Math.cos(angle + turn) * out, Math.sin(angle + turn) * out];
    const points: readonly Spot[] = [at(-0.17, radius - 2), at(0, radius + 15 * reach), at(0.17, radius - 2)];
    shape(pen, points, colour, 0);
    line(pen, points, INK, 1.4);
  }
}

/** A swollen old star: a huge face that boils in slow cells, with loops of fire standing off its edge. */
export function giantStar(pen: Pen, { colour, time, reach }: Burning): void {
  const radius = 45;
  rays(pen, radius, colour, reach * (1 + Math.sin(time * 1.3) * 0.08));
  for (const [angle, size] of [
    [-2.4, 15],
    [-0.7, 11],
    [0.5, 13],
    [2.6, 9],
  ] as const) {
    const lift = size * reach * (1 + Math.sin(time * 0.8 + angle * 3) * 0.15);
    pen.save();
    pen.rotate(angle);
    pen.beginPath();
    pen.moveTo(radius - 2, -size * 0.7);
    pen.bezierCurveTo(radius + lift * 1.3, -size, radius + lift * 1.3, size, radius - 2, size * 0.7);
    pen.stroke(INK, 5);
    pen.stroke(colour, 2.2);
    pen.restore();
  }
  pen.beginPath();
  for (let bristle = 0; bristle < 70; bristle += 1) {
    const angle = (bristle / 70) * TAU;
    const long = (3 + chance(bristle) * 7) * reach * (1 + Math.sin(time * 3 + bristle) * 0.2);
    gouge(pen, Math.cos(angle) * (radius + 1), Math.sin(angle) * (radius + 1), long, 1.2, angle + 0.18);
  }
  pen.fill(INK);
  body(pen, radius, colour);
  const next = series(33);
  // The cells of boiling gas, each a ragged ring that slowly swells and sinks.
  for (let cell = 0; cell < 24; cell += 1) {
    const [angle, out] = [cell * 2.4, Math.sqrt((cell + 0.5) / 24) * radius * 0.86];
    const size = (4.4 + next() * 4) * (1 + Math.sin(time * 0.9 + cell) * 0.12);
    const [x, y] = [Math.cos(angle) * out, Math.sin(angle) * out];
    const edge: Spot[] = Array.from({ length: 6 }, (_, corner) => {
      const turn = (corner / 6) * TAU + cell;
      const wide = size * (0.7 + chance(cell * 6 + corner) * 0.6);
      return [x + Math.cos(turn) * wide, y + Math.sin(turn) * wide * 0.85];
    });
    curve(pen, edge);
    pen.stroke(cell % 3 === 0 ? INK : WARM[2], cell % 3 === 0 ? 1.7 : 1);
  }
}

/** A dead ember of a star: tiny and fierce, with thin cross-shaped light and rings round it. */
export function dwarfStar(pen: Pen, { colour, time, reach }: Burning): void {
  const radius = 10;
  const pulse = 1 + Math.sin(time * 5) * 0.05;
  for (const [out, dash] of [
    [19, [3, 4]],
    [29, [1.5, 6]],
  ] as const) {
    pen.beginPath();
    pen.arc(0, 0, out * (0.5 + reach * 0.5), time * 0.4, time * 0.4 + TAU);
    pen.stroke(INK, 1.2, dash);
  }
  glints(
    pen,
    radius,
    Array.from({ length: 4 }, (_, index) => {
      const long = index % 2 === 0 ? 58 : 46;
      return [(index / 4) * TAU - Math.PI / 2, radius + (long - radius) * reach * pulse, 4] as const;
    }),
    colour,
  );
  body(pen, radius, colour);
  ring(pen, 0, 0, radius * 0.56, 1.1, INK);
  dot(pen, -2, -2, 2.2, PAPER);
}
