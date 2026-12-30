export const clamp = (value: number, least = 0, most = 1): number => Math.min(most, Math.max(least, value));

export const mix = (from: number, to: number, share: number): number => from + (to - from) * share;

/** 0 before `from`, 1 after `to`, and a soft way between them. */
export function ease(from: number, to: number, value: number): number {
  const share = clamp((value - from) / (to - from));
  return share * share * (3 - 2 * share);
}

const NEAR = 0.0005;

/** A share of the way from one number to another. So near that nobody sees the difference, it is there. */
export const towards = (from: number, to: number, share: number): number =>
  Math.abs(to - from) < NEAR ? to : from + (to - from) * share;
