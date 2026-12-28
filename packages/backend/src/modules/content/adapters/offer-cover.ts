import {
  OFFER_COVER_V3_SCHEMA,
  type OfferCover,
  type OfferCoverVersion,
  type ScrollCover,
} from '@knowscroll/contracts';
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
  const front = frontOf(stored);
  return front === undefined ? undefined : { version: OFFER_COVER_V3_SCHEMA, ...front };
}

/**
 * The largest cover, in bytes of JSON. An offer is stored whole with everything it shows, in a row of at most 32 KiB, and a first stage with
 * many things a model drew could fill it alone. Such a Scroll is offered without a cover, as one that is opened at once.
 */
const LARGEST_COVER = 10_000;

/** What the front of a `scroll-document.v4` shows beside its title and the line under it; `undefined` when there is none to give. */
export function frontOf(document: unknown): Omit<ScrollCover, 'version' | 'parts'> | undefined {
  const read = readScroll(document);
  if (read.kind === 'invalid') return undefined;
  const front = {
    readingMinutes: readingMinutesOf(read.scroll),
    paragraphs: read.scroll.paragraphs.length,
    picture: coverOf(read.scroll),
  };
  return Buffer.byteLength(JSON.stringify(front)) <= LARGEST_COVER ? front : undefined;
}
