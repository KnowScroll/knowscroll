import { BUILT_WORDS } from './state-words-built.js';
import { LIVING_WORDS } from './state-words-living.js';
import { OBJECT_WORDS } from './state-words-objects.js';
import { WORLD_WORDS } from './state-words-world.js';
import type { Seen } from './entry.js';
import { THINGS, type StateOf, type ThingName } from './things.js';

/**
 * What one sees of a thing in a state, written so that it can stand after the thing's name: "a table" and "laid for a meal, with bread
 * and a jug". A name such as `few` or `laid` says nothing to somebody who has not seen the drawing. Only what is seen, never what it
 * means. '' means that the name says it all. Where the looks of a thing show a state differently, each look has its own words.
 */
export const STATE_WORDS: { readonly [Name in ThingName]: Readonly<Record<StateOf<Name>, Seen>> } = {
  ...LIVING_WORDS,
  ...OBJECT_WORDS,
  ...BUILT_WORDS,
  ...WORLD_WORDS,
};

/** The words for a thing in this state and look, or undefined for a state that the thing does not have. */
export function stateWords(name: ThingName, state: string, look: string | undefined): string | undefined {
  const states: Readonly<Record<string, Seen>> = STATE_WORDS[name];
  const seen = states[state];
  if (typeof seen !== 'object') return seen;
  return seen[look ?? THINGS[name].looks?.[0] ?? ''];
}
