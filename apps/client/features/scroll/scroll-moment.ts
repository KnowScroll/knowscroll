import {
  LIMITS,
  momentOf,
  momentOfBeat,
  whyNoMoment,
  SCROLL_DOCUMENT_V2_SCHEMA_VERSION,
  SCROLL_DOCUMENT_V3_SCHEMA_VERSION,
  SCROLL_SCHEMA,
  type Moment,
  type NoMoment,
} from '@knowscroll/scroll-model';
import { positionIds, type OpenedScrollFolio } from './scroll-session';

/**
 * The moment (Share a moment, D-292) a place of an opened Folio Scroll is: a v2 Scroll's read stop, a v3 Scroll's beat
 * or a v4 Scroll's paragraph, whose id is what the shared snippet's anchor names. `undefined` for a call, a place the Scroll does not have, or words
 * that run past one passage.
 */
export function momentOfPlace(scroll: OpenedScrollFolio, placeId: string): Moment | undefined {
  const { document } = scroll;
  switch (document.schemaVersion) {
    case SCROLL_SCHEMA: {
      const text = document.paragraphs.find(({ id }) => id === placeId)?.text;
      return text === undefined || text.length > LIMITS.passageChars ? undefined : { stopId: placeId, quote: text };
    }
    case SCROLL_DOCUMENT_V3_SCHEMA_VERSION:
      return momentOfBeat(document, placeId);
    case SCROLL_DOCUMENT_V2_SCHEMA_VERSION:
      return momentOf(document, placeId);
  }
}

/**
 * Why the place on screen cannot be shared as a moment, or `undefined` when it can. A v3 or v4 Scroll has no call to give
 * away, so a beat or paragraph is always a moment unless its words run past one passage.
 */
export function whyNoMomentAt(scroll: OpenedScrollFolio, placeId: string | undefined): NoMoment | undefined {
  const { document } = scroll;
  if (document.schemaVersion === SCROLL_DOCUMENT_V2_SCHEMA_VERSION) return whyNoMoment(document, placeId);
  if (placeId === undefined || !positionIds(scroll).includes(placeId)) return 'no_stop';
  return momentOfPlace(scroll, placeId) === undefined ? 'too_long' : undefined;
}
