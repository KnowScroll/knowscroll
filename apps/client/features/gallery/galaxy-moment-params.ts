import { STAR_COUNTS, type StarCount } from './galaxy-gallery-fixtures';
import { first, type Raw } from './gallery-params';

/** What `/gallery-space?scene=galaxy` reads of the moment a star becomes a galaxy (#984). */
export interface MomentParams {
  /** The moment plays as the page opens (`moment=1`); false: the galaxy as it was, at rest. */
  readonly moment: boolean;
  /** How many stars the galaxy has: 3, 4 or 6. */
  readonly stars: StarCount;
  /** A tap skips the moment this many seconds into it (for clips; null: nobody taps). */
  readonly skip: number | null;
}

const number = (value: string | undefined): number | null => {
  const read = Number(value);
  return value !== undefined && value !== '' && Number.isFinite(read) ? read : null;
};

/**
 * Reads `moment` (`1` plays it), `stars` (`3`, `4` or `6`; default 4) and `skip` (seconds). Anything else falls back to
 * the default. With `t` the page shows a still of the moment at that scene time (the moment begins at 4.5), and with
 * `film=1` it is stepped through time from the browser, as the flights are.
 */
export function readMomentParams(raw: Raw): MomentParams {
  const stars = number(first(raw['stars']));
  const skip = number(first(raw['skip']));
  return {
    moment: first(raw['moment']) === '1',
    stars: STAR_COUNTS.find((count) => count === stars) ?? 4,
    skip: skip === null ? null : Math.max(0, skip),
  };
}
