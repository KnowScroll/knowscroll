import { cuts, line, ring, type Spot } from '../../pen/marks.js';
import { chance, mix, TAU } from '../../pen/numbers.js';
import type { Pen } from '../../pen/pen.js';
import { RUST } from '../../pen/tones.js';
import type { DrawPiece } from '../look.js';
import { cutColour, RIM } from '../rim.js';
import { circle, pierced, pin } from './metal.js';

/** The distance from tooth to tooth along the rim. Every wheel has it, so that any two of them mesh. */
const PITCH = 13;

/** The round of teeth. Worn, they are ground down unevenly, and here and there one is gone. */
function teeth(radius: number, depth: number, count: number, worn: number, seed: number): readonly Spot[] {
  /** Where the corners of one tooth lie, in shares of the pitch, and how high: 0 at the root, 1 at the tip. */
  const profile = [
    [0, 0],
    [0.14, 0],
    [0.3, 1],
    [0.56, 1],
    [0.72, 0],
  ] as const;
  return Array.from({ length: count }, (_, tooth) => {
    const gone = chance(seed + tooth * 3) < 0.24 ? 0.95 : 0.3 + chance(seed + tooth) * 0.45;
    const left = 1 - worn * gone;
    return profile.map(([share, high]): Spot => {
      const angle = ((tooth + share) / count) * TAU;
      const reach = radius - depth + depth * high * left;
      return [Math.cos(angle) * reach, Math.sin(angle) * reach];
    });
  }).flat();
}

/** The openings between the spokes, through which one sees what lies behind. */
function openings(inner: number, outer: number, spokes: number): readonly (readonly Spot[])[] {
  return Array.from({ length: spokes }, (_, index) => {
    const half = Math.min(4.5, outer * 0.1);
    const from = (index / spokes) * TAU;
    const to = ((index + 1) / spokes) * TAU;
    const arc = (radius: number): readonly Spot[] =>
      Array.from({ length: 7 }, (_, step): Spot => {
        const angle = mix(from + half / radius, to - half / radius, step / 6);
        return [Math.cos(angle) * radius, Math.sin(angle) * radius];
      });
    return [...arc(outer), ...[...arc(inner)].reverse()];
  });
}

/** Rust and scratches, and a crack from the rim: what long service leaves. */
function wear(pen: Pen, radius: number, worn: number, seed: number): void {
  pen.save();
  pen.fade(worn);
  cuts(
    pen,
    RUST,
    Array.from({ length: 6 }, (_, index) => {
      const angle = chance(seed + index + 20) * TAU;
      const reach = radius * (0.45 + chance(seed + index + 40) * 0.4);
      return [Math.cos(angle) * reach, Math.sin(angle) * reach, radius * 0.22, radius * 0.045, angle + 1.7] as const;
    }),
  );
  line(
    pen,
    [
      [radius * 0.86, radius * 0.08],
      [radius * 0.62, radius * 0.14],
      [radius * 0.55, radius * 0.03],
      [radius * 0.34, radius * 0.08],
    ],
    '#E6D9B8',
    1.2,
  );
  pen.restore();
}

/** A toothed wheel with spokes, a hub and its pin. */
export const drawCog: DrawPiece = (pen, { width, thread, seed, is }) => {
  const radius = width / 2 - RIM;
  const depth = Math.min(7, radius * 0.22);
  const count = Math.max(6, Math.round((TAU * (radius - depth / 2)) / PITCH));
  const worn = is('worn');
  const root = radius - depth;
  const spokes = radius < 30 ? 0 : radius < 62 ? 5 : 6;
  const holes = spokes === 0 ? [] : openings(radius * 0.32, root - Math.max(5, radius * 0.12), spokes);
  pierced(pen, teeth(radius, depth, count, worn, seed), holes, thread);
  const ink = cutColour(thread);
  if (root > 12) ring(pen, 0, 0, root - Math.max(2.6, radius * 0.05), 1, ink);
  const hub = Math.max(2, radius * (spokes === 0 ? 0.3 : 0.2));
  pin(pen, 0, 0, hub, thread);
  // A key holds the wheel to its shaft, so that its turning can be seen.
  if (hub > 4) pierced(pen, circle(0, -hub * 0.62, hub * 0.16), [], !thread);
  if (worn > 0.01) wear(pen, root, worn, seed);
};
