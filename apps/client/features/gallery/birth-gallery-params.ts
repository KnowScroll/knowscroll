import { BIRTH_SECONDS } from '../universe/voyage/birth/birth-curve';

/** What `/gallery-space?scene=birth` reads from its address. */
export interface BirthGalleryParams {
  /** Birth time of the still, in seconds. */
  readonly t: number;
  /** The core's radius in points. */
  readonly radius: number;
  /** Play the birth in real time from 0, looping after a pause, instead of drawing one still. */
  readonly play: boolean;
}

type Raw = Readonly<Record<string, string | string[] | undefined>>;

const first = (value: string | string[] | undefined): string | undefined => (Array.isArray(value) ? value[0] : value);

function number(raw: string | undefined, fallback: number, low: number, high: number): number {
  if (raw === undefined || raw.trim() === '') return fallback;
  const value = Number(raw);
  return Number.isFinite(value) ? Math.min(high, Math.max(low, value)) : fallback;
}

/**
 * Reads `t` (0 to the length of the birth, 1.3 by default: the shell just open), `r` (the core's radius, 44 by default:
 * a core among others; the first core is 88) and `play` from the address. Anything that is not a number falls back.
 */
export function readBirthParams(raw: Raw): BirthGalleryParams {
  return {
    t: number(first(raw['t']), 1.3, 0, BIRTH_SECONDS),
    radius: number(first(raw['r']), 44, 8, 200),
    play: first(raw['play']) === '1',
  };
}
