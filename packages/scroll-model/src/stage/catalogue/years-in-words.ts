import type { Years } from './years.js';

const yearInWords = (year: number): string => (year < 0 ? `${String(-year)} BC` : String(year));

/** "1600 to 1950", "after 1880". */
export function yearsInWords({ from, to }: Years): string {
  if (from === undefined) return to === undefined ? 'any time' : `before ${yearInWords(to)}`;
  return to === undefined ? `after ${yearInWords(from)}` : `${yearInWords(from)} to ${yearInWords(to)}`;
}
