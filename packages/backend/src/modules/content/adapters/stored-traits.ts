import { readingMinutesOf, readScroll, SCROLL_SCHEMA } from '@knowscroll/scroll-model';
import { traitsOfDocument, type EncounterTraits } from '../domain/traits.js';
import { declaredFormat } from './stored-scroll.js';

/**
 * The public traits of a stored document of any format. A `scroll-document.v4` is a stage Scroll: its picture changes as it is read and
 * there is nothing to play, so what people do with it teaches the same thing as a document v3 (D-526). Its reading time is counted here
 * from its words, because the document does not hold it. It corrects no named myth.
 */
export function traitsOfStored(document: unknown): EncounterTraits {
  if (declaredFormat(document) !== SCROLL_SCHEMA) return traitsOfDocument(document);
  const read = readScroll(document);
  return {
    playLevel: 'stage',
    ...(read.kind === 'valid' ? { readingMinutes: readingMinutesOf(read.scroll) } : {}),
  };
}
