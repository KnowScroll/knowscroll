/** A Scroll: its document, how long it takes to read, and its cover. The checks before it is stored are in `../admission`. */
export {
  Paragraph,
  Scroll,
  SCROLL_SCHEMA,
  SCROLL_SIZE,
  type Paragraph as ScrollParagraph,
  type ScrollParts,
} from './document.js';
export { readScroll, type ScrollOutcome } from './read.js';
export { coverOf, paragraphOf } from './cover.js';
export { READING_TIME_VERSION, readingMinutesOf, readingSecondsOf, wordsOf, WORDS_PER_MINUTE } from './reading-time.js';
