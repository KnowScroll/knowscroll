import { describe, expect, it } from 'vitest';
import { hasWords, markWords, searchable } from './search-words';

describe('what somebody types into the search', () => {
  it('is searched for from two letters on, without the spaces around it', () => {
    expect(searchable('  far   tide ')).toBe('far tide');
    expect([searchable(''), searchable(' '), searchable('t'), searchable(' t ')]).toEqual([
      undefined,
      undefined,
      undefined,
      undefined,
    ]);
    expect(searchable('🌊🌙')).toBe('🌊🌙');
    expect(searchable('a\u0000b c')).toBe('a b c');
  });

  it('is cut at 80 letters, never in the middle of one', () => {
    expect([...searchable('🌊'.repeat(90))!]).toHaveLength(80);
    expect(searchable(`${'x'.repeat(79)} y`)).toBe('x'.repeat(79));
  });

  it('is found in a name when every word is in it, in any order and any case', () => {
    expect(hasWords('Moon & tides', 'TIDE moon')).toBe(true);
    expect(hasWords('Tidewatchers', 'tide')).toBe(true);
    expect(hasWords('Moon & tides', 'tide sun')).toBe(false);
    expect(hasWords('100% sure', '100%')).toBe(true);
    expect(hasWords('1000 sure', '100%')).toBe(false);
  });

  it('is marked wherever it stands, with the letters as they were written', () => {
    expect(markWords('Tides on the far side. tide?', 'tide far')).toEqual([
      { text: 'Tide', found: true },
      { text: 's on the ', found: false },
      { text: 'far', found: true },
      { text: ' side. ', found: false },
      { text: 'tide', found: true },
      { text: '?', found: false },
    ]);
    expect(markWords('(really) 100%?', '(really) 100%')).toEqual([
      { text: '(really)', found: true },
      { text: ' ', found: false },
      { text: '100%', found: true },
      { text: '?', found: false },
    ]);
    expect(markWords('nothing here', 'tide')).toEqual([{ text: 'nothing here', found: false }]);
    // A party emoji is marked whole: half of its code would be words again.
    expect(markWords('Great :party-parrot: party', 'party')).toEqual([
      { text: 'Great ', found: false },
      { text: ':party-parrot:', found: true },
      { text: ' ', found: false },
      { text: 'party', found: true },
    ]);
    expect(markWords('so :blob-cheer: a tide', 'tide')).toEqual([
      { text: 'so :blob-cheer: a ', found: false },
      { text: 'tide', found: true },
    ]);
    // The longer word first, or "tides" would be marked as "tide" and an "s".
    expect(markWords('the tides', 'tide tides')).toEqual([
      { text: 'the ', found: false },
      { text: 'tides', found: true },
    ]);
  });
});
