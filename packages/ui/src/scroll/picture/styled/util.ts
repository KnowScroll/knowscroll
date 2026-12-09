/**
 * Small numeric and lookup helpers shared by the pen, the styles and the drawers. They are the prototype's helpers
 * (`kit.js`) with one addition: `at`, which turns a missing array entry into an error instead of `undefined`, so strict
 * indexing does not scatter checks over drawing code. A drawing that throws is caught by the host, which falls back to
 * the renderer a reader has today.
 */

export const clamp = (value: number, low = 0, high = 1): number => Math.max(low, Math.min(high, value));
export const lerp = (from: number, to: number, t: number): number => from + (to - from) * t;
/** The pen's own ease: in-out quadratic. (The standard motion curve is `ease` in `use-stage-pictures.ts`.) */
export const ease = (t: number): number => (t < 0.5 ? 2 * t * t : 1 - Math.pow(-2 * t + 2, 2) / 2);
export const ramp = (value: number, from: number, to: number): number => clamp((value - from) / (to - from));
/** One decimal, for path data. */
export const f1 = (n: number): number => Math.round(n * 10) / 10;
export const sum = (values: readonly number[]): number => values.reduce((a, b) => a + b, 0);

/** The entry at `index`; a missing one is a bug in the drawing, not a value. */
export function at<T>(list: readonly T[], index: number): T {
  const value = list[index];
  if (value === undefined) throw new RangeError(`no entry ${index} of ${list.length}`);
  return value;
}

/** FNV-1a over the code points of a string. */
export function hash(text: string): number {
  let h = 2166136261;
  for (const c of text) {
    h ^= c.charCodeAt(0);
    h = Math.imul(h, 16777619);
  }
  return h >>> 0;
}

/** A seeded random generator (mulberry32): the same seed draws the same picture, so nothing re-jitters per frame. */
export function rng(seed: string | number): () => number {
  let a = (typeof seed === 'number' ? seed : hash(seed)) >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}
