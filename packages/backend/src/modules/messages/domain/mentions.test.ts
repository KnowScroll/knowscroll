import { describe, expect, it } from 'vitest';
import { namesToResolve, parseMentions, resolveMentions, withoutMentions } from './mentions.js';

const roster = {
  people: [{ accountId: 'a1', handle: 'mira' }],
  residents: [{ residentId: 'explainer', name: 'Vega' }],
};

describe('parseMentions', () => {
  it('finds every @token at a word start, in text order, and skips @everyone and @here', () => {
    expect(parseMentions('hi @Mira and @everyone, @here!')).toEqual([{ token: 'Mira', start: 3, length: 5 }]);
    expect(parseMentions('@EVERYONE @Here')).toEqual([]);
  });

  it('does not treat the @ of an address as a mention', () => {
    expect(parseMentions('mail a@nova.example')).toEqual([]);
  });

  it('leaves trailing punctuation out of the token', () => {
    expect(parseMentions('@asha.rao.')).toEqual([{ token: 'asha.rao', start: 0, length: 9 }]);
    expect(parseMentions('thanks @kenji, @mira?')).toEqual([
      { token: 'kenji', start: 7, length: 6 },
      { token: 'mira', start: 15, length: 5 },
    ]);
  });

  it('reads a dotted handle as one token, so a trailing dot is not part of it', () => {
    expect(parseMentions('@Vega.thanks')).toEqual([{ token: 'Vega.thanks', start: 0, length: 12 }]);
  });

  it('counts offsets in UTF-16 code units', () => {
    const [found] = parseMentions('😀 @mira');
    expect(found).toEqual({ token: 'mira', start: 3, length: 5 });
    expect('😀 @mira'.slice(found!.start, found!.start + found!.length)).toBe('@mira');
  });
});

describe('resolveMentions', () => {
  it('resolves a handle to a person and a name to a resident, whatever the case, and drops the rest', () => {
    expect(resolveMentions(parseMentions('@mira @VEGA @kenji'), roster)).toEqual([
      { kind: 'person', accountId: 'a1', start: 0, length: 5 },
      { kind: 'resident', residentId: 'explainer', start: 6, length: 5 },
    ]);
  });

  it('resolves no resident in a room that has none', () => {
    expect(resolveMentions(parseMentions('@Vega'), { people: roster.people, residents: [] })).toEqual([]);
  });

  it('prefers a person handle over a resident name', () => {
    const both = { people: [{ accountId: 'a2', handle: 'vega' }], residents: roster.residents };
    expect(resolveMentions(parseMentions('@Vega'), both)).toEqual([
      { kind: 'person', accountId: 'a2', start: 0, length: 5 },
    ]);
  });

  it('keeps the first 10 of the resolved mentions', () => {
    const people = Array.from({ length: 12 }, (_, index) => ({ accountId: `a${index}`, handle: `p${index}` }));
    const text = people.map((person) => `@${person.handle}`).join(' ');
    const kept = resolveMentions(parseMentions(text), { people, residents: [] });
    expect(kept).toHaveLength(10);
    expect(kept.map((mention) => (mention.kind === 'person' ? mention.accountId : ''))).toEqual(
      people.slice(0, 10).map((person) => person.accountId),
    );
  });
});

describe('resolveMentions with a dot after the name', () => {
  const dotted = {
    people: [
      { accountId: 'a1', handle: 'mira' },
      { accountId: 'a2', handle: 'asha.rao' },
    ],
    residents: roster.residents,
  };

  it('retries a token that names no one without its last .part, so a missing space after a full stop still mentions', () => {
    expect(resolveMentions(parseMentions('@Vega.thanks!'), dotted)).toEqual([
      { kind: 'resident', residentId: 'explainer', start: 0, length: 5 },
    ]);
    expect(resolveMentions(parseMentions('@mira.what.now'), dotted)).toEqual([
      { kind: 'person', accountId: 'a1', start: 0, length: 5 },
    ]);
  });

  it('keeps a dotted handle whole and ignores a final dot', () => {
    expect(resolveMentions(parseMentions('@asha.rao.'), dotted)).toEqual([
      { kind: 'person', accountId: 'a2', start: 0, length: 9 },
    ]);
    expect(resolveMentions(parseMentions('@asha.rao.thanks'), dotted)).toEqual([
      { kind: 'person', accountId: 'a2', start: 0, length: 9 },
    ]);
  });

  it('prefers the longest name that matches', () => {
    const both = { people: [...dotted.people, { accountId: 'a3', handle: 'asha' }], residents: [] };
    expect(resolveMentions(parseMentions('@asha.rao'), both)).toEqual([
      { kind: 'person', accountId: 'a2', start: 0, length: 9 },
    ]);
    expect(resolveMentions(parseMentions('@asha.lee'), both)).toEqual([
      { kind: 'person', accountId: 'a3', start: 0, length: 5 },
    ]);
  });

  it('drops a token whose every shorter form names no one', () => {
    expect(resolveMentions(parseMentions('@kenji.rao'), dotted)).toEqual([]);
  });
});

describe('namesToResolve', () => {
  it('lists each token and every shorter form the resolver may match, lower-cased, once', () => {
    expect(namesToResolve(parseMentions('@Asha.Rao.x @asha'))).toEqual(['asha.rao.x', 'asha.rao', 'asha']);
    expect(namesToResolve([])).toEqual([]);
  });
});

describe('withoutMentions', () => {
  it('blanks every @word, including @everyone, and leaves an address alone', () => {
    expect(withoutMentions('@Nova thanks @everyone, mail a@nova.example')).toBe('  thanks  , mail a@nova.example');
  });

  it('leaves a text with no @ as it is', () => {
    expect(withoutMentions('thanks')).toBe('thanks');
  });
});
