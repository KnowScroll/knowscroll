/**
 * The first words a reply quotes. No database, clock or model.
 *
 * The wire schemas cap a quote's preview by string length, which counts UTF-16 units, so the cut counts units too:
 * an emoji is two. A cut never splits a character in half.
 */

/** The most UTF-16 units a quote preview holds, the closing ellipsis included. */
export const QUOTE_PREVIEW_UNITS = 120;

const ELLIPSIS = '…';

/** The original's words with runs of white space collapsed, cut to `QUOTE_PREVIEW_UNITS` with an ellipsis if longer. */
export function quotePreview(text: string): string {
  const words = text.replace(/\s+/gu, ' ').trim();
  if (words.length <= QUOTE_PREVIEW_UNITS) return words;
  const room = QUOTE_PREVIEW_UNITS - ELLIPSIS.length;
  let kept = '';
  for (const character of words) {
    if (kept.length + character.length > room) break;
    kept += character;
  }
  return `${kept}${ELLIPSIS}`;
}
