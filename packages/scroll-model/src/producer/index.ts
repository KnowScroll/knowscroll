/**
 * `@knowscroll/scroll-model/producer`: what code asks of the words of a Scroll while it is made, and of an answer about one:
 * no run of words copied from a source, and no figure that no passage states. And what the maker of its pictures is told about the catalogue. Client packages must never import this entry
 * (dependency-cruiser `clients-never-import-scroll-internals`).
 */
export { COPY_RUN_WORDS, copiedRuns } from './copied-runs.js';
export { unstatedFigures } from './figures.js';
export { countWords } from '../text.js';
export { BACKDROPS, THING_NOTES } from '../stage/notes.js';
