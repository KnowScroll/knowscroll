import { OFFER_COVER_V3_SCHEMA, type OfferCover } from '@knowscroll/contracts';
import { coverOf, readingMinutesOf, readScroll } from '@knowscroll/scroll-model';

/**
 * The cover of a stored Scroll, for a session that declared `offer-cover.v3`: what it shows beside its title and the line under it, which are
 * already in the offer. `undefined` when there is none to give; the client then opens the offer at once.
 */
export function coverOfDocument(document: unknown): OfferCover | undefined {
  const read = readScroll(document);
  if (read.kind === 'invalid') return undefined;
  return {
    version: OFFER_COVER_V3_SCHEMA,
    readingMinutes: readingMinutesOf(read.scroll),
    paragraphs: read.scroll.paragraphs.length,
    picture: coverOf(read.scroll),
  };
}
