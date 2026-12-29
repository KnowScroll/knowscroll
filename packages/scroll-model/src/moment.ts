import { sha256Hex } from './sha256.js';

export const LIMITS = {
  /** The most letters a shared passage has. */
  passageChars: 600,
} as const;

/** A moment of a Scroll (Share a moment, D-292): one paragraph, or one stop of an older Scroll, and its words as the card quotes them. */
export interface Moment {
  readonly stopId: string;
  readonly quote: string;
}

export const quoteHash = (quote: string): string => sha256Hex(quote);

/**
 * Where a moment stands: the paragraph, the whole of its text, and the hash of what the sender saw. It carries no words; the
 * card's quote is read from the exact revision.
 */
export function momentAnchorOf(moment: Moment) {
  return {
    kind: 'scroll_passage' as const,
    blockId: moment.stopId,
    start: 0,
    end: moment.quote.length,
    quoteHash: quoteHash(moment.quote),
  };
}

/** Whether a passage anchor is exactly this moment. */
export function anchorIsMoment(
  moment: Moment,
  anchor: { readonly start: number; readonly end: number; readonly quoteHash: string },
): boolean {
  return anchor.start === 0 && anchor.end === moment.quote.length && anchor.quoteHash === quoteHash(moment.quote);
}
