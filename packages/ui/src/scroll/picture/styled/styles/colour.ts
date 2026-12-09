import { clamp } from '../util';

/**
 * The few colour sums the round-6 styles need (the prototype wrote them inline in each style file): mixing two `#RRGGBB`
 * colours and turning one into `rgba(...)` with an alpha.
 */

const rgb = (hex: string): readonly [number, number, number] => {
  const channel = (from: number): number => parseInt(hex.slice(from, from + 2), 16);
  return [channel(1), channel(3), channel(5)];
};

/** `a` moved `t` (0 to 1) of the way to `b`, both `#RRGGBB`. */
export function mixHex(a: string, b: string, t: number): string {
  const [ar, ag, ab] = rgb(a);
  const [br, bg, bb] = rgb(b);
  const part = (from: number, to: number): string =>
    Math.round(clamp(from + (to - from) * t, 0, 255))
      .toString(16)
      .padStart(2, '0');
  return `#${part(ar, br)}${part(ag, bg)}${part(ab, bb)}`;
}

/** `#RRGGBB` as `rgba(r,g,b,alpha)`. */
export function rgbaOf(hex: string, alpha: number): string {
  const [r, g, b] = rgb(hex);
  return `rgba(${r},${g},${b},${alpha})`;
}
