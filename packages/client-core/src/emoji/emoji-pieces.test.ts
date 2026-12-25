import { describe, expect, test } from 'vitest';
import { cutShort, emojiPieces, onlyEmoji, spokenEmoji, tidyCut } from './emoji-pieces';
import { PARTY_EMOJI } from './party-emoji';

const words = (text: string) => ({ kind: 'words', text });
const parrot = { kind: 'party', code: 'party-parrot', name: 'party parrot' };

describe('a text as words and emoji', () => {
  test('plain words stay one piece, exactly as written', () => {
    for (const text of ['Did you see the second part?', '', ' two  blanks ', 'a\nb'])
      expect(emojiPieces(text)).toEqual(text === '' ? [] : [words(text)]);
  });

  test('a party code is its picture, and the words around it keep their blanks', () => {
    expect(emojiPieces('We did it :party-parrot: today')).toEqual([words('We did it '), parrot, words(' today')]);
    expect(emojiPieces(':party-parrot::party-parrot:')).toEqual([parrot, parrot]);
  });

  test('what only looks like a code stays words', () => {
    for (const text of [
      'lunch :lunch-at-12: ok',
      '10:30:45',
      'http://a.b:80/c:d:',
      ':tada',
      'party-parrot:',
      ': party-parrot :',
      ':Party-Parrot:',
    ])
      expect(emojiPieces(text)).toEqual([words(text)]);
  });

  test('a colon before a code does not hide it', () => {
    expect(emojiPieces('so::party-parrot:')).toEqual([words('so:'), parrot]);
    expect(emojiPieces(':nope:party-parrot:')).toEqual([words(':nope'), parrot]);
  });

  test('an emoji that Google has moving is named by its file', () => {
    expect(emojiPieces('yes 🎉!')).toEqual([words('yes '), { kind: 'emoji', text: '🎉', moving: '1f389' }, words('!')]);
  });

  test('a heart moves with and without its colour sign', () => {
    const moving = '2764_fe0f';
    expect(emojiPieces('❤️')).toEqual([{ kind: 'emoji', text: '❤️', moving }]);
    expect(emojiPieces('❤')).toEqual([words('❤')]);
  });

  test('joined emoji, skin tones and flags are one piece each', () => {
    for (const text of ['👩‍🚀', '👍🏽', '🇮🇳', '1️⃣', '🏴󠁧󠁢󠁳󠁣󠁴󠁿', '👨‍👩‍👧‍👦', '🧑🏽‍🚀', '❤️‍🔥']) {
      const pieces = emojiPieces(text);
      expect(pieces).toHaveLength(1);
      expect(pieces[0]).toMatchObject({ kind: 'emoji', text });
    }
    expect(emojiPieces('🇮🇳🇯🇵')).toHaveLength(2);
  });

  test('digits, signs and letters are never emoji', () => {
    for (const text of ['1', '#', '*', '©', '™', '→', 'ℹ', '☎', '✓', '日本'])
      expect(emojiPieces(text)).toEqual([words(text)]);
  });

  test('the pieces always put together the text again', () => {
    const text = 'a :party-parrot: 🎉 👩🏽‍🚀 :x: 1️⃣ ❤ ::blob-dance:: 🇮🇳🇮';
    const back = emojiPieces(text).map((piece) => (piece.kind === 'party' ? `:${piece.code}:` : piece.text));
    expect(back.join('')).toBe(text);
  });

  test('2,000 characters of emoji are cut at once', () => {
    const start = performance.now();
    expect(emojiPieces('🎉'.repeat(1000))).toHaveLength(1000);
    expect(emojiPieces(':'.repeat(2000))).toEqual([words(':'.repeat(2000))]);
    expect(emojiPieces(':a'.repeat(1000))).toEqual([words(':a'.repeat(1000))]);
    expect(performance.now() - start).toBeLessThan(200);
  });
});

describe('a message with nothing but emoji', () => {
  test('one to 23 of them, with or without blanks between', () => {
    expect(onlyEmoji('🎉')).toHaveLength(1);
    expect(onlyEmoji(' :party-parrot: 🎉\n❤️ ')).toHaveLength(3);
    expect(onlyEmoji('🎉'.repeat(23))).toHaveLength(23);
  });

  test('not with words, not with more, not with none', () => {
    for (const text of ['🎉 yes', '🎉'.repeat(24), '', '   ', ':nope:', '5']) expect(onlyEmoji(text)).toBeUndefined();
  });
});

describe('a text as it is said aloud', () => {
  test('a party emoji is said by its name, the others as they are', () => {
    expect(spokenEmoji('We did it :party-parrot:')).toBe('We did it party parrot');
    expect(spokenEmoji('a:party-parrot::blob-dance:b 🎉')).toBe('a party parrot, dancing blob b 🎉');
    expect(spokenEmoji('no code here')).toBe('no code here');
  });
});

describe('a text that was cut short', () => {
  test('half a code at the end goes away', () => {
    expect(tidyCut('We did it :party-par…')).toBe('We did it…');
    expect(tidyCut('We did it :party-parrot:…')).toBe('We did it :party-parrot:…');
    expect(tidyCut('We did it :p…')).toBe('We did it…');
    expect(tidyCut('…ty-parrot: we did it')).toBe('…we did it');
  });

  test('other words stay', () => {
    for (const text of [
      'at 10:3…',
      'see: th…',
      '…he said: no',
      '…yes: that',
      '…left: it',
      'a :zzz…',
      'whole',
      ':party-parrot',
    ])
      expect(tidyCut(text)).toBe(text);
  });
});

describe('making a text short', () => {
  test('leaves a short one alone and ends a long one with …', () => {
    expect(cutShort('short', 5)).toBe('short');
    expect(cutShort('far too long', 8)).toBe('far too…');
    expect(cutShort('longer', 5)).toBe('long…');
  });

  test('never leaves half an emoji', () => {
    expect(cutShort('We did it :party-parrot: today', 20)).toBe('We did it…');
    expect(cutShort('family 👨‍👩‍👧 here', 10)).toBe('family…');
    expect(cutShort('ab😀cd', 4)).toBe('ab😀…');
  });
});

describe('the party emoji', () => {
  test('every code is its own, short, and in small letters', () => {
    const codes = PARTY_EMOJI.map(({ code }) => code);
    expect(new Set(codes).size).toBe(codes.length);
    for (const code of codes) expect(code).toMatch(/^[a-z]+(-[a-z]+)*$/);
    for (const { name } of PARTY_EMOJI) expect(name).toMatch(/^[a-z ]+$/);
  });

  // Those Slack has in common with everybody are in the list, where every code must be different (`emoji-list.test.ts`).
  test('none has the code of one that Slack made for itself', () => {
    const slack =
      'bowtie squirrel glitch_crab piggy cubimal_chick dusty_stick slack slack_call pride thumbsup_all shipit simple_smile';
    const theirs = slack.split(' ').map((code) => code.replaceAll('_', '-'));
    expect(PARTY_EMOJI.filter(({ code }) => theirs.includes(code))).toEqual([]);
  });
});
