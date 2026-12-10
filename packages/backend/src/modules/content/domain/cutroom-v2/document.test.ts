import { describe, expect, it } from 'vitest';
import { creditLinesOf, reelSummaryOf, REEL_SUMMARY_MAX } from './document.js';

const credits = `# Credits and posting checklist

- Music: "Life of Riley" Kevin MacLeod (incompetech.com), Licensed under Creative Commons: By Attribution 4.0, https://creativecommons.org/licenses/by/4.0/ (put this line in the post description; ISRC USUAN1400054 answers a Content ID claim)
- Voice: synthetic (heygen/heygen-voice-1-turbo:free): tick the AI-label toggle on Reels and TikTok.
`;

describe('the credits of a cutroom-v2 Reel (D-472)', () => {
  it('keeps the licence lines and leaves out the posting checklist', () => {
    expect(creditLinesOf(credits)).toEqual([
      'Music: "Life of Riley" Kevin MacLeod (incompetech.com), Licensed under Creative Commons: By Attribution 4.0, https://creativecommons.org/licenses/by/4.0/',
    ]);
    expect(creditLinesOf('')).toEqual([]);
  });

  it('adds a Credits paragraph to the answer only when there are licence lines', () => {
    expect(reelSummaryOf('The answer.', '')).toBe('The answer.');
    expect(reelSummaryOf('The answer.', credits)).toMatch(/^The answer\.\n\nCredits: Music: "Life of Riley"/);
  });

  it('never goes over what the document allows, and gives up the answer before the credits', () => {
    const summary = reelSummaryOf('x'.repeat(5000), credits);
    expect(summary.length).toBeLessThanOrEqual(REEL_SUMMARY_MAX);
    expect(summary).toContain('Credits: Music:');
    expect(summary).toContain('…');
    expect(reelSummaryOf('y'.repeat(5000), '').length).toBe(REEL_SUMMARY_MAX);
  });
});
