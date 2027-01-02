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
