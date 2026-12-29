import { THINGS, yearsOf, type ThingEntry, type Years } from '../catalogue/index.js';
import type { SceneStage } from '../language.js';

/** Since when a thing is one of our own time. */
const OUR_TIME = 1950;
/** Of when the people are whom nothing dresses: passers-by, and a crowd of no particular kind. */
const UNSAID = 1880;
/** A crowd of these looks is dressed for whatever year it stands in, so it says nothing about the year. */
const DRESSED_TO_FIT: ReadonlySet<string> = new Set(['people', 'women', 'workers']);

function datesOf(thing: SceneStage['things'][string]): Years | undefined {
  if (!('is' in thing)) return undefined;
  const entry: ThingEntry = THINGS[thing.is];
  const look = thing.look ?? entry.looks?.[0];
  if (thing.is === 'crowd' && DRESSED_TO_FIT.has(look ?? '')) return undefined;
  return yearsOf(thing.is, look);
}

/**
 * A year in which all these dated things can be met, where it cannot be the year the unnamed people are dressed for: a knight must
 * not be passed by top hats. Nothing where that dress will do, or where the things are of times that never met.
 */
function yearShownBy(dates: readonly Years[]): number | undefined {
  const from = Math.max(...dates.map((each) => each.from ?? -Infinity));
  const to = Math.min(...dates.map((each) => each.to ?? Infinity));
  if (from > to || (from <= UNSAID && to >= UNSAID)) return undefined;
  // Well inside the time, not at its edge, where the dress of the next one begins.
  return to < UNSAID ? Math.max(from, to - 40) : Math.min(to, from + 20);
}

/**
 * Of what time the people nobody names are, decided once for the whole stage so that nobody changes their clothes while a reader
 * watches: the year the stage gives, or else what the things on it show.
 */
export function timeOf({ year, things }: SceneStage): { readonly year: number | undefined; readonly ofToday: boolean } {
  if (year !== undefined) return { year, ofToday: false };
  const dates = Object.values(things)
    .map(datesOf)
    .filter((each) => each !== undefined);
  if (dates.some((each) => (each.from ?? 0) >= OUR_TIME)) return { year: undefined, ofToday: true };
  return { year: yearShownBy(dates), ofToday: false };
}
