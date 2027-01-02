import {
  READING_TIME_VERSION,
  readingSecondsOf,
  wordsOf,
  type Scroll,
  type ScrollParagraph,
} from '@knowscroll/scroll-model';
import { PARAGRAPH_FACTS_VERSION, type ReadingFacts } from '../domain/reading-facts.js';

/** The least time a paragraph is visible to count as read, however short it is (D-128). */
const LEAST_VISIBLE_MS = 500;
/** The share of the time its words take that a paragraph needs (D-128). */
const READ_SHARE = 0.4;

/** The unit kind of paragraph facts, as stored with every mapping of a Scroll. */
export const STORY_PARAGRAPH_UNIT = 'story-paragraph';

/** Quiet reading of plain prose, the pace the reading time of a Scroll is counted at. */
const READING_WORDS_PER_MINUTE = 230;

/**
 * Time a paragraph needs to count as read: 40 % of the time its own words take, and never under half a second (D-128, D-431). It is the
 * paragraph's share of the time it was on screen beside others (the shared clock, #761).
 */
export function minVisibleMsOfParagraph(paragraph: Pick<ScrollParagraph, 'text'>): number {
  const nominalMs = (wordsOf(paragraph) * 60_000) / READING_WORDS_PER_MINUTE;
  return Math.max(LEAST_VISIBLE_MS, Math.round(nominalMs * READ_SHARE));
}

/**
 * The reading facts of a stored `scroll-document.v4` (facts version 5). One unit for each paragraph in reading order, weighted by its words.
 * The estimate is the Scroll's own reading time, the moments for new pictures included. Everything is counted from the document here,
 * because the document holds no measures.
 */
export function paragraphFactsOf(scroll: Pick<Scroll, 'paragraphs' | 'staging'>): ReadingFacts {
  const blocks = scroll.paragraphs.map((paragraph) => ({
    id: paragraph.id,
    weight: wordsOf(paragraph),
    type: STORY_PARAGRAPH_UNIT,
    seen: { kind: 'visible' as const, minVisibleMs: minVisibleMsOfParagraph(paragraph) },
  }));
  return {
    v: PARAGRAPH_FACTS_VERSION,
    measuresVersion: READING_TIME_VERSION,
    totalWeight: blocks.reduce((total, block) => total + block.weight, 0),
    estimatedReadingMs: readingSecondsOf(scroll) * 1000,
    blocks,
    nested: [],
  };
}
