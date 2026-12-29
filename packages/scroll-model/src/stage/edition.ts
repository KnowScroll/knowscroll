import type { Staging, Thing } from './language.js';

/**
 * The words a picture can be written in grow: a new thing, a new state or look of one, a new place. An app that is already open or
 * installed draws only the words it was built with, so it says which edition of them it has, and the server gives it nothing newer
 * (`ClientCapabilities.catalogue`).
 *
 * New words are added here as one more list at the end: the second list is edition 3. `edition.test.ts` fails until they are. A list that
 * an app was built with never changes, and a word never goes away: a Scroll that uses it can be read for ever.
 *
 * A word is written as `is lamp`, `place harbour`, `weather fog`, and for a look or a state with its thing: `lamp look street`, `lamp state lit`.
 */
export const ADDED: readonly (readonly string[])[] = [];

/** The newest edition: what this build can draw. */
export const CATALOGUE_EDITION = 1 + ADDED.length;

/** Every text in it with the name of its field. What a writer wrote is among them too, and is no word of the language. */
function fieldsOf(value: unknown, field: string): readonly string[] {
  if (typeof value === 'string') return [`${field} ${value}`];
  if (Array.isArray(value)) return value.flatMap((each) => fieldsOf(each, field));
  if (typeof value !== 'object' || value === null) return [];
  // The keys of `now` are ids that the writer chose.
  return Object.entries(value).flatMap(([key, each]) => fieldsOf(each, field === 'now' ? field : key));
}

const wordsOfThing = (thing: Thing, changes: readonly (string | number | undefined)[]): readonly string[] => {
  if ('drawn' in thing) return [];
  const states = [thing.state, ...changes].filter((state) => typeof state === 'string');
  const looks = thing.look === undefined ? [] : [thing.look];
  return [...states.map((state) => `${thing.is} state ${state}`), ...looks.map((look) => `${thing.is} look ${look}`)];
};

/** The words of the language that these pictures use. */
const wordsOf = (staging: Staging): readonly string[] => [
  ...fieldsOf(staging, ''),
  ...staging.stages.flatMap((stage) =>
    stage.kind === 'scene'
      ? Object.entries(stage.things).flatMap(([id, thing]) =>
          wordsOfThing(
            thing,
            stage.beats.map(({ now }) => now?.[id]),
          ),
        )
      : [],
  ),
];

/** The edition an app must have to draw these pictures: that of the newest word in them. */
export function editionFor(staging: Staging, added = ADDED): number {
  const used = new Set(wordsOf(staging));
  // The first list is edition 2, and `findLastIndex` says -1 for none of them: edition 1.
  return added.findLastIndex((words) => words.some((word) => used.has(word))) + 2;
}
