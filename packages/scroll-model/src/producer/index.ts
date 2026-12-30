/**
 * `@knowscroll/scroll-model/producer`: what only the making of a Scroll needs. Of its words: no run of them copied from a source, and no
 * figure that no passage states. Of its pictures: what the writer model is told about the catalogue, and which two are the same.
 * Client packages must never import this entry (dependency-cruiser `clients-never-import-scroll-internals`).
 */
export { COPY_RUN_WORDS, copiedRuns } from './copied-runs.js';
export { unstatedFigures } from './figures.js';
export { countWords } from '../text.js';
export { BACKDROPS, THING_NOTES } from '../stage/notes.js';
export { castOfPictures } from '../stage/cast.js';
export { yearsInWords } from '../stage/catalogue/years-in-words.js';
