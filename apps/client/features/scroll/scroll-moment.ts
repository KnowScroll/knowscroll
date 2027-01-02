import { LIMITS, type Moment } from '@knowscroll/scroll-model';
import type { OpenedScroll } from './scroll-session';

/**
 * The moment (Share a moment, D-292) that a paragraph of an opened Scroll is; the id of the paragraph is what the anchor of the shared
 * snippet names. `undefined` for a place the Scroll does not have, and for words that run past one passage.
 */
export function momentOfPlace({ document }: OpenedScroll, placeId: string): Moment | undefined {
  const quote = document.paragraphs.find(({ id }) => id === placeId)?.text;
  return quote === undefined || quote.length > LIMITS.passageChars ? undefined : { stopId: placeId, quote };
}

/** Why the place on screen cannot be shared as a moment: there is no paragraph there, or its words run past one passage. */
export type NoMoment = 'no_stop' | 'too_long';

export function whyNoMomentAt(scroll: OpenedScroll, placeId: string | undefined): NoMoment | undefined {
  if (placeId === undefined || !scroll.document.paragraphs.some(({ id }) => id === placeId)) return 'no_stop';
  return momentOfPlace(scroll, placeId) === undefined ? 'too_long' : undefined;
}
