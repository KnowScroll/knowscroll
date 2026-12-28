import { OFFER_COVER_V3_SCHEMA, type OfferCover, type OfferCoverVersion } from '@knowscroll/contracts';
import { coverOf, readingMinutesOf, readScroll, SCROLL_SCHEMA, type PictureStyleId } from '@knowscroll/scroll-model';
import { coverOfOlder } from './older-scrolls/cover.js';

/**
 * The cover of a stored Scroll for a session that declared these cover versions (`declaredCoverSchemas`), or `undefined`: then the client
 * opens the offer as one without a cover. A `scroll-document.v4` has its own cover and no other: the first picture, the reading minutes
 * and the number of paragraphs. The title and the line under it are already in the offer.
 */
export function coverOfDocument(
  document: unknown,
  declared: readonly OfferCoverVersion[],
  pictureStyle?: PictureStyleId,
): OfferCover | undefined {
  if (typeof document !== 'object' || document === null) return undefined;
  const stored = document as Record<string, unknown>;
  if (stored['schemaVersion'] !== SCROLL_SCHEMA) return coverOfOlder(stored, declared, pictureStyle);
  if (!declared.includes(OFFER_COVER_V3_SCHEMA)) return undefined;
  const read = readScroll(stored);
  if (read.kind === 'invalid') return undefined;
  return {
    version: OFFER_COVER_V3_SCHEMA,
    readingMinutes: readingMinutesOf(read.scroll),
    paragraphs: read.scroll.paragraphs.length,
    picture: coverOf(read.scroll),
  };
}
