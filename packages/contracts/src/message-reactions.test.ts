import { describe, expect, it } from 'vitest';
import { ReadConversationChangesSchema } from './conversations.js';
import {
  compareReactionKinds,
  MESSAGE_REACTION_KINDS,
  MessageReactionKindSchema,
  PARTY_EMOJI_CODES,
} from './message-reactions.js';
import { ReadDiscussionSchema } from './rooms.js';
import { ReadThreadHistorySchema } from './threads.js';

const taken = (kind: unknown) => MessageReactionKindSchema.safeParse(kind).success;

describe('what a reaction can be (D-147, D-516)', () => {
  it('is one of the five, one emoji, or one party emoji', () => {
    for (const kind of [
      ...MESSAGE_REACTION_KINDS,
      '🎉',
      '❤️',
      '👍🏽',
      '✌🏻',
      '🇮🇳',
      '🏴󠁧󠁢󠁳󠁣󠁴󠁿',
      '1️⃣',
      '#️⃣',
      '👨‍👩‍👧‍👦',
      '👩🏻‍❤️‍💋‍👨🏿',
      '🏳️‍🌈',
      '❤️‍🔥',
      '😶‍🌫️',
      '🕵️‍♀️',
      ...PARTY_EMOJI_CODES.map((code) => `:${code}:`),
    ])
      expect([kind, taken(kind)]).toEqual([kind, true]);
  });

  // A phone with an older system has to read a chat in which somebody used it. Which ones exist is for the server to say.
  it('can be an emoji that is newer than the one who reads it', () => {
    for (const kind of ['\u{1FAFF}', '\u{1F8FF}']) expect([kind, taken(kind)]).toEqual([kind, true]);
  });

  it('is never words, nor two of them', () => {
    for (const kind of [
      'thumbs_up',
      'Heart',
      '',
      ' ',
      'a',
      '1',
      '#',
      '©',
      '❤',
      '🏽',
      '🇮',
      '🎉🎉',
      '🎉 ',
      ' 🎉',
      'no 🎉',
      '🎉‍',
      '🎉\u{e0061}\u{e007f}',
      '😀‍😀‍😀‍😀‍😀',
      ':nope:',
      ':tada:',
      'party-parrot',
      ':party-parrot::party-parrot:',
      7,
      null,
    ])
      expect([kind, taken(kind)]).toEqual([kind, false]);
  });

  it('stands in an order that says nothing about who was first', () => {
    const mixed = ['🎉', ':party-parrot:', 'question', '👍🏽', 'spark', '👍', ':blob-cheer:', 'heart'];
    const order = ['spark', 'heart', 'question', ':blob-cheer:', ':party-parrot:', '🎉', '👍', '👍🏽'];
    expect([...mixed].sort(compareReactionKinds)).toEqual(order);
    expect([...mixed].reverse().sort(compareReactionKinds)).toEqual(order);
  });
});

describe('a page that can draw emoji reactions says so', () => {
  const id = (n: number) => `00000000-0000-4000-8000-${n.toString(16).padStart(12, '0')}`;
  const scope = { accountId: id(1), privacyEpoch: 2 };
  const cursor = 'x'.repeat(40);
  const reads = [
    [ReadConversationChangesSchema, 'direct-conversation.v1'],
    [ReadThreadHistorySchema, 'content-thread.v1'],
    [ReadDiscussionSchema, 'rooms.v1'],
  ] as const;

  it.each(reads)('%#: it is asked for with the read, and only as true', (schema, version) => {
    const issues = (extra: object) => {
      const read = { version, readId: id(2), scope, limit: 20, cursor, ...extra };
      return (schema.safeParse(read).error?.issues ?? []).map(({ path, code }) => `${code} ${path.join('.')}`);
    };
    const without = issues({});
    expect(issues({ emojiReactions: true })).toEqual(without);
    expect(issues({ emojiReactions: false })).toHaveLength(without.length + 1);
  });
});
