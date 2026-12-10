/** The most a Reel document's summary may hold (`ReelDocumentSchema`). */
export const REEL_SUMMARY_MAX = 2000;

/**
 * The licence lines of a cut's `CREDITS.md`, as readers may see them (D-472): the lines that carry a licence, without the leading dash
 * and without the posting checklist's own instructions in brackets. The voice line and other notes for a person who posts the Reel
 * elsewhere are not licence lines and are left out.
 */
export function creditLinesOf(credits: string): readonly string[] {
  return credits
    .split(/\r?\n/)
    .map((line) => line.trim())
    .filter((line) => line.startsWith('- ') && /licen[cs]/i.test(line))
    .map((line) =>
      line
        .slice(2)
        .replace(/\s*\((?:put this line|ISRC)[^)]*\)/gi, '')
        .trim(),
    )
    .filter((line) => line !== '');
}

/**
 * The summary of the Reel: the engine's answer, then a "Credits:" paragraph when there are licence lines. The credits are kept
 * whole when they fit; the answer gives way, ending in an ellipsis, so the summary is never more than the document allows.
 */
export function reelSummaryOf(answer: string, credits: string): string {
  const lines = creditLinesOf(credits);
  const paragraph = lines.length === 0 ? '' : `\n\nCredits: ${lines.join(' ')}`.slice(0, REEL_SUMMARY_MAX - 1);
  const room = REEL_SUMMARY_MAX - paragraph.length;
  const body = answer.length <= room ? answer : `${answer.slice(0, Math.max(0, room - 1)).trimEnd()}…`;
  return `${body}${paragraph}`;
}
