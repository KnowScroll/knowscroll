import { describe, expect, it } from 'vitest';
import { excerptOf, likePattern, searchWords, talkSearchCursor } from './talk-search.js';

const id = '0199a000-0000-7000-8000-00000000000a';

describe('the words somebody searches for', () => {
  it('are looked for one by one, each once', () => {
    expect(searchWords('tides  Moon tides moon')).toEqual(['tides', 'Moon']);
    expect(searchWords('चाँद और समुद्र')).toEqual(['चाँद', 'और', 'समुद्र']);
  });
  it('are plain letters: nothing in them is a pattern', () => {
    expect(likePattern('100%')).toBe('%100\\%%');
    expect(likePattern('a_b')).toBe('%a\\_b%');
    expect(likePattern('c:\\')).toBe('%c:\\\\%');
  });
});

describe('the part of a message that is shown', () => {
  const long = `${'before '.repeat(40)}the far tide is as high ${'after '.repeat(40)}`.trim();
  it('is the whole message when it is short, on one line', () => {
    expect(excerptOf('the far\n\ntide', ['tide'])).toBe('the far tide');
  });
  it('has the first of the words in it, with what stands around it, cut between words', () => {
    const excerpt = excerptOf(long, ['tide']);
    expect(excerpt).toMatch(/^…before before .*the far tide is as high after .*after…$/);
    expect([...excerpt].length).toBeLessThanOrEqual(162);
  });
  it('starts at the beginning when the word is near it', () => {
    expect(excerptOf(`A tide ${'after '.repeat(40)}`, ['TIDE'])).toMatch(/^A tide after/);
  });
  it('finds a word with letters that mean something in a pattern', () => {
    expect(excerptOf(`${'before '.repeat(40)}is it (really) 100%?`, ['(really)'])).toMatch(/is it \(really\) 100%\?$/);
  });
  it('never cuts a letter in two, also where there are no spaces', () => {
    const waves = '🌊'.repeat(500);
    const excerpt = excerptOf(`${waves}tide${waves}`, ['tide']);
    expect(excerpt).toContain('🌊tide🌊');
    expect(excerpt.replaceAll('🌊', '')).toBe('…tide…');
    expect([...excerpt].length).toBeLessThanOrEqual(162);
  });
  it('shows the start when the database matched letters that differ here', () => {
    expect(excerptOf(long, ['nowhere'])).toMatch(/^before before/);
  });
});

describe('the place where a page of results ended', () => {
  it('comes back as it was, and nothing else is taken for one', () => {
    const position = { recordedMs: 1_793_000_000_123, messageId: id };
    expect(talkSearchCursor.decode(talkSearchCursor.encode(position))).toEqual(position);
    expect(talkSearchCursor.encode(position)).toMatch(/^kts1_/);
    expect(talkSearchCursor.decode(`kci1_${talkSearchCursor.encode(position).slice(5)}`)).toBeUndefined();
    expect(talkSearchCursor.decode('kts1_nothing')).toBeUndefined();
    expect(
      talkSearchCursor.decode(talkSearchCursor.encode({ recordedMs: Number.MAX_SAFE_INTEGER, messageId: id })),
    ).toBeUndefined();
  });
});
