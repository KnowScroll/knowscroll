import { describe, expect, it } from 'vitest';
import { boxText, messageText, turnCode } from './box-text';
import { PARTY_EMOJI } from './party-emoji';

describe('what stands in the message box', () => {
  it('is one letter for each party emoji, so the cursor steps over it as over a letter', () => {
    const box = boxText('We did it :party-parrot: today');
    expect(box).toHaveLength('We did it x today'.length);
    expect(messageText(box)).toBe('We did it :party-parrot: today');
  });

  it('comes back as it was, for every one of them and for texts without any', () => {
    const everyone = PARTY_EMOJI.map(({ code }) => `:${code}:`).join('');
    expect(new Set(boxText(everyone)).size).toBe(PARTY_EMOJI.length);
    for (const text of [everyone, '', 'at 10:30: no', '🎉 ❤️ :nope: a:party-parrot:b', '\u{f8ff} from a Mac'])
      expect(messageText(boxText(text))).toBe(text);
  });
});

describe('a letter of the kind we use for them, from somewhere else', () => {
  it('never becomes a party emoji that nobody wrote', () => {
    expect(messageText(boxText('a\u{e000}b'))).toBe('a\u{fffd}b');
    expect(messageText(boxText('\u{e02f}:blob-cheer:'))).toBe('\u{fffd}:blob-cheer:');
  });
});

describe('a whole code', () => {
  const known = (code: string) => (code === 'tada' ? '🎉' : undefined);

  it('turns into its emoji when its second colon is typed', () => {
    expect(turnCode('so :tada:', 9, known)).toEqual({ text: 'so 🎉', caret: 5 });
    expect(turnCode('so :tada: and more', 9, known)).toEqual({ text: 'so 🎉 and more', caret: 5 });
    expect(turnCode('🎉:tada:', 8, known)).toEqual({ text: '🎉🎉', caret: 4 });
  });

  it.each([
    ['one nobody knows', ':nope:', 6],
    ['one before the cursor went on', 'so :tada: ', 10],
    ['a time', 'at 10:tada:', 11],
    ['an address', 'http://x:tada:', 14],
  ])('is left as it is: %s', (_, text, caret) => expect(turnCode(text, caret, known)).toEqual({ text, caret }));
});
