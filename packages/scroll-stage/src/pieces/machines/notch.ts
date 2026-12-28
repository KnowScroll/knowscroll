import type { Spot } from '../../pen/marks.js';
import { chance } from '../../pen/numbers.js';

/**
 * The outline of a flat body that breaks: a ragged notch opens from its top edge and runs down until, at 1, it is through. It stays one
 * outline all the way, so nothing jumps.
 */
export function notched(
  long: number,
  short: number,
  broken: number,
  gap: number,
  seed: number,
): { readonly outline: readonly Spot[]; readonly edges: readonly (readonly Spot[])[] } {
  const [half, top, foot] = [long / 2, -short / 2, short / 2];
  const whole: readonly Spot[] = [
    [-half, top],
    [half, top],
    [half, foot],
    [-half, foot],
  ];
  if (broken <= 0.01) return { outline: whole, edges: [] };
  const depth = short * Math.min(1, broken * 1.3);
  const open = gap * broken;
  const teeth = 6;
  const side = (way: -1 | 1): readonly Spot[] =>
    Array.from({ length: teeth }, (_, index): Spot => {
      const share = index / teeth;
      const jag = (chance(seed + index) - 0.5) * Math.min(14, short * 0.5) * Math.min(1, share * 3);
      return [jag + way * (open / 2) * (1 - share * 0.55), top + depth * share];
    });
  const tip: Spot = [(chance(seed + 9) - 0.5) * 4, top + depth];
  const left = [...side(-1), tip];
  const right = [...side(1), tip];
  return {
    outline: [[-half, top], ...left, ...[...right].reverse().slice(1), [half, top], [half, foot], [-half, foot]],
    edges: [left, right],
  };
}
