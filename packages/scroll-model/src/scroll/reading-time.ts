import { countWords } from '../text.js';
import type { Paragraph, Scroll } from './document.js';

/** Quiet reading of plain prose on a phone. */
export const WORDS_PER_MINUTE = 230;
/** A new picture is looked at for a moment. One that only changes is seen while the words are read. */
const SECONDS_PER_STAGE = 2;

/** The name of this way of counting. Reading records keep it, so that a new way is never mixed with an old one. */
export const READING_TIME_VERSION = 'scroll-measures.v4';

export const wordsOf = (paragraph: Pick<Paragraph, 'text'>): number => countWords(paragraph.text);

export function readingSecondsOf({ paragraphs, staging }: Pick<Scroll, 'paragraphs' | 'staging'>): number {
  const words = paragraphs.reduce((total, paragraph) => total + wordsOf(paragraph), 0);
  return Math.round((words * 60) / WORDS_PER_MINUTE + staging.stages.length * SECONDS_PER_STAGE);
}

/** In minutes with one decimal, as covers and lists show it. */
export const readingMinutesOf = (scroll: Pick<Scroll, 'paragraphs' | 'staging'>): number =>
  Math.max(0.1, Math.round(readingSecondsOf(scroll) / 6) / 10);
