import { countOf, nameWithTruth } from '../universe-lists';

/**
 * What the orbit dial calls a system. The new look calls it a star, as every word of the new Universe does; with the
 * switch off the dial says "system" as it always did. Only the words that name the kind of place are here: a place's own
 * name and its counts are the dial's.
 */
export interface DialWords {
  /** The wheel's name for a screen reader. */
  readonly wheel: string;
  readonly searchField: string;
  readonly searchButton: string;
  readonly filterButton: string;
  readonly tapHint: string;
  readonly noMatch: string;
  readonly noneYet: string;
  readonly entry: (name: string, planets: number, hypothetical: boolean) => string;
  readonly chooseAnother: (name: string, hypothetical: boolean) => string;
  readonly position: (at: number, of: number) => string;
  readonly matches: (at: number, of: number) => string;
}

const word = (kind: 'system' | 'star'): DialWords => {
  const noun = kind;
  const Noun = kind === 'star' ? 'Star' : 'System';
  return {
    wheel: `${Noun}s`,
    searchField: `Search your ${noun}s`,
    searchButton: `Search ${noun}s`,
    filterButton: `Filter ${noun}s`,
    tapHint: `Tap a ${noun} to choose · turn for the next`,
    noMatch: `No ${noun} has that name.`,
    noneYet: `No ${noun}s here yet.`,
    entry: (name, planets, hypothetical) =>
      nameWithTruth(`${name}, a ${noun}, ${countOf(planets, 'planet')}`, hypothetical),
    chooseAnother: (name, hypothetical) => nameWithTruth(`${name}, choose another ${noun}`, hypothetical),
    position: (at, of) => `${Noun} ${at} of ${of}`,
    matches: (at, of) => `${at} of ${of} ${noun}s match`,
  };
};

const SYSTEM = word('system');
const STAR = word('star');

/** The dial's words: stars in the new look, systems otherwise. */
export const dialWords = (star: boolean): DialWords => (star ? STAR : SYSTEM);
