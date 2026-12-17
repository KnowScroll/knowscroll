import { describe, expect, it } from 'vitest';
import type { RoomMention, RoomMessage, RoomMessageQuote } from '@knowscroll/contracts';
import {
  liveRoomReply,
  mentionSpans,
  roomAnsweredView,
  roomAuthorName,
  roomMessagePreview,
  roomQuoteView,
  roomReplyBar,
  withReaction,
} from './room-reply';

const id = (n: number) => `0199c000-0000-7000-8000-${n.toString(16).padStart(12, '0')}`;
const asha = { kind: 'person' as const, personId: id(10), handle: 'asha', displayName: 'Asha' };
const lena = { kind: 'person' as const, personId: id(11), handle: 'lena', displayName: 'Lena' };
const vega = {
  kind: 'ai' as const,
  residentId: 'r1',
  role: 'explainer' as const,
  colour: 'sun' as const,
  name: 'Vega',
  label: 'AI · Explainer',
};
const at = '2026-10-24T08:00:00.000Z';

const message = (sequence: number, author: typeof asha | typeof vega, value: string): RoomMessage => ({
  messageId: id(100 + sequence),
  sequence,
  status: 'available',
  author,
  recordedAt: at,
  body: { kind: 'text', text: value },
});

describe('the words of a reply in a room', () => {
  it('names a person, "You" for the reader, and a resident by its name', () => {
    expect(roomAuthorName(lena, asha.personId)).toBe('Lena');
    expect(roomAuthorName(asha, asha.personId)).toBe('You');
    expect(roomAuthorName(vega, asha.personId)).toBe('Vega');
  });

  it('previews the first words of a text, a card’s note, and nothing for a card without one', () => {
    expect(roomMessagePreview(message(1, lena, `  a   long\nline ${'x'.repeat(200)}`))).toHaveLength(120);
    const card = {
      ...message(2, lena, ''),
      body: {
        kind: 'content',
        content: { status: 'unavailable' },
        note: 'look at this',
      },
    } as unknown as RoomMessage;
    expect(roomMessagePreview(card)).toBe('look at this');
    expect(roomMessagePreview({ messageId: id(3), sequence: 3, status: 'removed' })).toBe('');
  });
});

describe('the quote of a reply', () => {
  const quote = (sequence: number, original: RoomMessageQuote['original']): RoomMessageQuote => ({
    messageId: id(100 + sequence),
    sequence,
    original,
  });

  it('prefers the reader’s own copy of the original, and can quote a resident', () => {
    const loaded = [message(1, vega, 'About two and a half times wider.')];
    expect(
      roomQuoteView(quote(1, { status: 'available', author: lena, preview: 'old words' }), loaded, asha.personId),
    ).toEqual({
      messageId: id(101),
      sequence: 1,
      author: 'Vega',
      preview: 'About two and a half times wider.',
    });
  });

  it('uses the server’s words when the original is older than what is loaded, and says "You" for the reader’s own', () => {
    expect(
      roomQuoteView(quote(1, { status: 'available', author: asha, preview: 'my question' }), [], asha.personId),
    ).toMatchObject({ author: 'You', preview: 'my question' });
    expect(
      roomQuoteView(quote(1, { status: 'available', author: asha, preview: 'so :party-par…' }), [], undefined),
    ).toMatchObject({ preview: 'so…' });
  });

  it('reads as removed when the original is gone, in the server’s copy or the reader’s own', () => {
    expect(roomQuoteView(quote(1, { status: 'unavailable' }), [], asha.personId)).toMatchObject({ author: undefined });
    const loaded: RoomMessage[] = [{ messageId: id(101), sequence: 1, status: 'removed' }];
    expect(
      roomQuoteView(quote(1, { status: 'available', author: lena, preview: 'x' }), loaded, asha.personId),
    ).toMatchObject({ author: undefined, preview: '' });
  });
});

describe('the quote of a reply on its way in a room', () => {
  it('is the reader’s copy of what it answers, and has no author once that is gone', () => {
    const asked = message(1, vega, 'About two and a half times wider.');
    expect(roomAnsweredView(asked.messageId, [asked], undefined)).toMatchObject({
      author: 'Vega',
      sequence: asked.sequence,
    });
    const gone: RoomMessage = { messageId: asked.messageId, sequence: asked.sequence, status: 'removed' };
    expect(roomAnsweredView(asked.messageId, [gone], undefined)).toMatchObject({ author: undefined, preview: '' });
    expect(roomAnsweredView(asked.messageId, [], undefined)).toBeUndefined();
  });

  it('says when the reader blocked who wrote it, and nothing at all of a resident’s message they keep away', () => {
    const { messageId, sequence } = message(1, vega, 'About two and a half times wider.');
    const of = (status: 'blocked' | 'muted' | 'removed') =>
      roomAnsweredView(messageId, [{ messageId, sequence, status }], undefined);
    expect(of('blocked')).toMatchObject({ author: undefined, preview: '', blocked: true });
    expect(of('removed')?.blocked).toBeUndefined();
    // A resident's message can still be answered: the reply is only refused for another reason, so it can be tried again.
    expect(of('muted')).toBeUndefined();
  });
});

describe('a message cut into plain words and mentions', () => {
  const person = (start: number, length: number): RoomMention => ({ kind: 'person', person: lena, start, length });
  const resident = (start: number, length: number): RoomMention => ({
    kind: 'resident',
    resident: vega,
    start,
    length,
  });

  it('cuts the text at the stored offsets, in order, and keeps every other word', () => {
    expect(mentionSpans('@lena hi, ask @Vega how big', [person(0, 5), resident(14, 5)])).toEqual([
      { kind: 'mention', mention: person(0, 5) },
      { kind: 'words', text: ' hi, ask ' },
      { kind: 'mention', mention: resident(14, 5) },
      { kind: 'words', text: ' how big' },
    ]);
  });

  it('counts UTF-16 code units, so an emoji before a mention does not shift it', () => {
    const words = '🙂 @lena';
    expect(mentionSpans(words, [person(3, 5)])).toEqual([
      { kind: 'words', text: '🙂 ' },
      { kind: 'mention', mention: person(3, 5) },
    ]);
  });

  it('draws plain words for a stored mention that does not sit on an @ in the text', () => {
    expect(mentionSpans('hello there', [person(0, 5)])).toEqual([{ kind: 'words', text: 'hello there' }]);
    expect(mentionSpans('@lena', [person(2, 9)])).toEqual([{ kind: 'words', text: '@lena' }]);
  });

  it('skips a mention that overlaps the one before it', () => {
    expect(mentionSpans('@lena', [person(0, 5), resident(2, 3)])).toEqual([{ kind: 'mention', mention: person(0, 5) }]);
  });

  it('is one run of words when nothing is mentioned', () => {
    expect(mentionSpans('just words', undefined)).toEqual([{ kind: 'words', text: 'just words' }]);
  });
});

describe('putting the reader’s reaction on a message', () => {
  const held = (kind: 'spark' | 'heart', ...people: (typeof asha)[]) => ({ kind, mine: people.includes(asha), people });

  it('adds the reader to a kind, in the order of the five kinds, and counts them', () => {
    expect(withReaction([held('heart', lena)], 'spark', true, asha)).toEqual([
      { kind: 'spark', mine: true, people: [asha] },
      { kind: 'heart', mine: false, people: [lena] },
    ]);
    expect(withReaction([held('spark', lena)], 'spark', true, asha)).toEqual([
      { kind: 'spark', mine: true, people: [lena, asha] },
    ]);
  });

  it('takes any emoji, after the five and always in the same order (D-516)', () => {
    const before = [held('heart', lena), { kind: '🎉', mine: false, people: [lena] }];
    const after = withReaction(before, ':party-parrot:', true, asha);
    expect(after?.map(({ kind, mine }) => [kind, mine])).toEqual([
      ['heart', false],
      [':party-parrot:', true],
      ['🎉', false],
    ]);
    expect(withReaction(after, ':party-parrot:', false, asha)).toEqual(before);
  });

  it('takes the reader off, drops a kind nobody holds, and leaves nothing as no field', () => {
    expect(withReaction([held('spark', lena, asha)], 'spark', false, asha)).toEqual([
      { kind: 'spark', mine: false, people: [lena] },
    ]);
    expect(withReaction([held('spark', asha)], 'spark', false, asha)).toBeUndefined();
    expect(withReaction(undefined, 'heart', false, asha)).toBeUndefined();
  });

  it('does not add the reader twice', () => {
    expect(withReaction([held('spark', asha)], 'spark', true, asha)).toEqual([held('spark', asha)]);
  });
});

describe('the bar above the message box while a reply waits', () => {
  const answered = message(1, vega, 'About two and a half times wider.') as Extract<
    RoomMessage,
    { status: 'available' }
  >;

  it('names the author and quotes the first words, a resident by its name', () => {
    expect(roomReplyBar(answered)).toEqual({ author: 'Vega', preview: 'About two and a half times wider.' });
    expect(roomReplyBar(message(2, asha, 'mine') as typeof answered).author).toBe('Asha');
  });

  it('goes once the reader’s own copy shows the original is no longer shown, and stays while it is not loaded', () => {
    expect(liveRoomReply(answered, [answered])).toBe(answered);
    expect(liveRoomReply(answered, [])).toBe(answered);
    expect(
      liveRoomReply(answered, [{ messageId: answered.messageId, sequence: 1, status: 'removed' }]),
    ).toBeUndefined();
    expect(liveRoomReply(undefined, [answered])).toBeUndefined();
  });
});
