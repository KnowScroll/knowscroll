import { OFFER_COVER_V3_SCHEMA, type OfferCover } from '@knowscroll/contracts';
import { coverOf, readingMinutesOf, readScroll } from '@knowscroll/scroll-model';

/**
 * The largest cover, in bytes of JSON. An offer is stored whole with everything it shows, in a row of at most 32 KiB, and a first stage with
 * many things a model drew could fill it alone. Such a Scroll is offered without a cover, as one that is opened at once.
 */
const LARGEST_COVER = 10_000;

/**
 * The cover of a stored Scroll, for a session that declared `offer-cover.v3`: what it shows beside its title and the line under it, which are
 * already in the offer. `undefined` when there is none to give; the client then opens the offer at once.
 */
export function coverOfDocument(document: unknown): OfferCover | undefined {
  const read = readScroll(document);
  if (read.kind === 'invalid') return undefined;
  const front = {
    readingMinutes: readingMinutesOf(read.scroll),
    paragraphs: read.scroll.paragraphs.length,
    picture: coverOf(read.scroll),
  };
  if (Buffer.byteLength(JSON.stringify(front)) > LARGEST_COVER) return undefined;
  return { version: OFFER_COVER_V3_SCHEMA, ...front };
}
