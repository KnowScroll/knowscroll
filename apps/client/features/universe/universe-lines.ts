import { countOf } from './universe-lists';

/**
 * The mono line under a star's name in the new look: "A star · 3 planets · 1 room". Every number is a count of what the
 * star holds, never of what is left. A room is named only when there is one, and a friend's star has none to count.
 * `quiet` is Lately's own fact: with Lately on and nothing new for a while, the line says so.
 */
export function starLine(facts: {
  readonly planets: number;
  readonly rooms?: number;
  readonly quiet: boolean;
}): string {
  return [
    'A star',
    facts.planets > 0 ? countOf(facts.planets, 'planet') : 'no planets yet',
    ...(facts.rooms !== undefined && facts.rooms > 0 ? [countOf(facts.rooms, 'room')] : []),
    ...(facts.quiet ? ['quiet lately'] : []),
  ].join(' · ');
}

/** The mono line under "Your universe" in the new look: "All of it · 7 stars". Nothing to say before the first star has formed. */
export const universeLine = (stars: number): string | undefined =>
  stars > 0 ? `All of it · ${countOf(stars, 'star')}` : undefined;

/** The mono line under "Your universe" at your first stars, where there is a web stop above them: the whole web is "All of it". */
export const FIRST_STARS_LINE = 'Your first stars';
