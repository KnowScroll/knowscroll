/** The sums every drawing uses. Nothing here is random: the same input always gives the same picture. */
export const TAU = Math.PI * 2;

export const clamp = (value: number, least = 0, most = 1): number => Math.min(most, Math.max(least, value));
export const mix = (from: number, to: number, share: number): number => from + (to - from) * share;
/** 0 before `from`, 1 after `to`, straight between them. */
export const ramp = (from: number, to: number, value: number): number => clamp((value - from) / (to - from));
/** Like `ramp`, with a soft start and a soft end. */
export const ease = (from: number, to: number, value: number): number => {
  const share = ramp(from, to, value);
  return share * share * (3 - 2 * share);
};

/** A fixed number from 0 to 1 for any index: the place of a star, the lean of a chimney. */
export const chance = (index: number): number => {
  const wave = Math.sin(index * 127.1 + 3.7) * 43758.5453;
  return wave - Math.floor(wave);
};

/** A series of fixed numbers from 0 to 1 that starts at `seed`. */
export const series = (seed: number): (() => number) => {
  let state = seed | 0;
  return () => {
    state = (state + 0x6d2b79f5) | 0;
    let bits = Math.imul(state ^ (state >>> 15), 1 | state);
    bits = (bits + Math.imul(bits ^ (bits >>> 7), 61 | bits)) ^ bits;
    return ((bits ^ (bits >>> 14)) >>> 0) / 4294967296;
  };
};

/** A whole number from a word, to start a series with. */
export const seedOf = (word: string): number => {
  let seed = 7;
  for (let index = 0; index < word.length; index += 1) seed = (seed * 31 + word.charCodeAt(index)) | 0;
  return seed;
};
