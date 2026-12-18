import { describe, expect, test } from 'vitest';
import { MessageReactionKindSchema } from '@knowscroll/contracts';
import { emojiPieces } from './emoji-pieces';
import { movingCodeOf } from './moving-emoji';
import { codeQuery } from './code-query';
import { emojiGroups, findEmoji, inTone, listedOf, movingPicks, textOfCode } from './emoji-list';
import { PARTY_EMOJI } from './party-emoji';

const all = emojiGroups.flatMap(({ emoji }) => emoji);
const codesFor = (typed: string, most = 5) => findEmoji(typed, most).map(({ code }) => code);

describe('the list of all emoji', () => {
  test('party first, then every group, and each has a code of its own', () => {
    expect(emojiGroups.map(({ name }) => name).slice(0, 3)).toEqual(['Party', 'Smileys', 'People']);
    expect(emojiGroups[0]?.emoji).toHaveLength(PARTY_EMOJI.length);
    expect(all.length).toBeGreaterThan(1700);
    const codes = all.flatMap((emoji) => emoji.codes);
    expect(new Set(codes).size).toBe(codes.length);
  });

  test('each one, as it is put into a text, is drawn as one emoji', () => {
    const odd = all.filter(({ text }) => {
      const pieces = emojiPieces(text);
      return pieces.length !== 1 || pieces[0]?.kind === 'words';
    });
    expect(odd.map(({ name }) => name)).toEqual([]);
  });

  test('each one, in every skin tone, can be a reaction, and is one that exists', () => {
    // The server's own check (`reaction-kind.ts` in the backend). It is newer than some browsers, so it is not in the contract.
    const exists = new RegExp(String.raw`^\p{RGI_Emoji}$`, 'v');
    const refused = all
      .flatMap((emoji) => ([0, 1, 2, 3, 4, 5] as const).map((tone) => inTone(emoji, tone)))
      .filter(
        (kind) => !MessageReactionKindSchema.safeParse(kind).success || !(kind.startsWith(':') || exists.test(kind)),
      );
    expect([...new Set(refused)]).toEqual([]);
  });

  test('a skin tone goes to those that have tones, and to nothing else', () => {
    const of = (code: string) => all.find((emoji) => emoji.code === code)!;
    expect(inTone(of('+1'), 3)).toBe('👍🏽');
    expect(inTone(of('v'), 1)).toBe('✌🏻');
    expect(inTone(of('tada'), 3)).toBe('🎉');
    expect(inTone(of('+1'), 0)).toBe('👍');
    expect(inTone(of('party-parrot'), 3)).toBe(':party-parrot:');
  });
});

describe('looking for an emoji', () => {
  test('by the beginning of its code or of a word in it, the closest first', () => {
    expect(codesFor('par').slice(0, 2)).toEqual(['party-parrot', 'parrot-left']);
    expect(codesFor('tada')[0]).toBe('tada');
    expect(codesFor('thumbsup')[0]).toBe('+1');
    expect(codesFor('+1')[0]).toBe('+1');
    expect(codesFor('joy')[0]).toBe('joy');
    expect(codesFor('danc', 50)).toEqual(expect.arrayContaining(['blob-dance', 'dancer']));
  });

  test('by what it shows', () => {
    expect(codesFor('celebrat', 20)).toContain('tada');
    expect(codesFor('party popper', 20)).toContain('tada');
    expect(codesFor('headphones', 20)).toEqual(expect.arrayContaining(['blob-jam', 'headphones']));
  });

  test('capitals and blanks do not matter, and nonsense finds nothing', () => {
    expect(codesFor('  TaDa ')[0]).toBe('tada');
    expect(codesFor('qqzzx')).toEqual([]);
    expect(codesFor('   ')).toEqual([]);
  });
});

describe('a code while it is typed', () => {
  test('from two letters after a colon that begins a word', () => {
    expect(codeQuery('See you :pa', 11)).toEqual({ start: 8, query: 'pa' });
    expect(codeQuery(':+1', 3)).toEqual({ start: 0, query: '+1' });
    expect(codeQuery('a :pa b', 5)).toEqual({ start: 2, query: 'pa' });
    expect(codeQuery('🎉:pa', 5)).toEqual({ start: 2, query: 'pa' });
  });

  test('not in a time, an address, a smiley or too early', () => {
    for (const text of ['at 10:30', 'http://a', 'so:pa', ':p', ':', ': pa', 'x :P', ':)'])
      expect(codeQuery(text, text.length)).toBeUndefined();
  });

  test('a whole code gives its emoji', () => {
    expect(textOfCode('tada')).toBe('🎉');
    expect(textOfCode('thumbsup')).toBe('👍');
    expect(textOfCode('party-parrot')).toBe(':party-parrot:');
    expect(textOfCode('nope')).toBeUndefined();
  });
});

test('the ones used last are found again by their text, and an unknown one is left out', () => {
  expect(listedOf(['🎉', ':party-parrot:', ':gone:']).map(({ name }) => name)).toEqual([
    'party popper',
    'party parrot',
  ]);
});

test('every emoji of the moving row is known and moves', () => {
  expect(movingPicks).toHaveLength(32);
  for (const { text } of movingPicks) expect(movingCodeOf(text), text).toBeDefined();
});
