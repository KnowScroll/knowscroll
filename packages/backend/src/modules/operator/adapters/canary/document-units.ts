import type { ExposureDocumentResponse } from '@knowscroll/contracts';
import {
  CATALOGUE_EDITION,
  SCROLL_SCHEMA,
  WORDS_PER_MINUTE,
  wordsOf,
  type ClientCapabilities,
} from '@knowscroll/scroll-model';
import type { ReadingUnit } from '../../domain/canary/reading-plan.js';

/** What the canary says it can render when it opens: a Scroll and a Reel, as the app declares. */
export const CANARY_CAPABILITIES: ClientCapabilities = {
  documentSchemas: [SCROLL_SCHEMA, 'reel-document.v1'],
  catalogue: CATALOGUE_EDITION,
  blocks: {},
};

/**
 * The reading units of the document the exposure presented: its paragraphs, with the time their words take. The same document the reader
 * would be shown, so no stored reading fact is needed.
 */
export function readingUnitsOf(document: ExposureDocumentResponse['document']): readonly ReadingUnit[] {
  return document.paragraphs.map((paragraph) => ({
    id: paragraph.id,
    nominalMs: Math.round((wordsOf(paragraph) * 60_000) / WORDS_PER_MINUTE),
  }));
}
