import { describe, expect, it } from 'vitest';
import { MAX_REACTION_KINDS, type MessageReactionKind, type PublicPersonRef } from '@knowscroll/contracts';
import { extrasOf, readExtras } from './extras.js';
import type { ExtrasStore, ReactionKey, ReactionRow, ReactionStore } from './ports.js';
import { planReaction } from './reactions.js';

const person = (accountId: string): PublicPersonRef => ({
  kind: 'person',
  personId: accountId,
  handle: accountId,
  displayName: accountId,
});

/** One scope with message 1, and whatever reactions are on it. */
function chat(first: readonly (readonly [string, MessageReactionKind])[] = []) {
  let held = [...first];
  const is = ({ accountId, kind }: ReactionKey) => held.some(([who, what]) => who === accountId && what === kind);
  const store: ReactionStore<null> & ExtrasStore<null, PublicPersonRef> = {
    messageRef: (_, scopeId, messageId) =>
      Promise.resolve(scopeId === 'chat' && messageId === 'm1' ? { sequence: 1, removed: false } : undefined),
    hasReaction: (_, reaction) => Promise.resolve(is(reaction)),
    kindsOn: () => Promise.resolve([...new Set(held.map(([, kind]) => kind))]),
    setReaction: (_, { accountId, kind, present }) => {
      held = held.filter(([who, what]) => who !== accountId || what !== kind);
      if (present) held.push([accountId, kind]);
      return Promise.resolve();
    },
    reactionsOf: () =>
      Promise.resolve(
        held.map(([accountId, kind]): ReactionRow => ({ sequence: 1, kind, accountId, person: person(accountId) })),
      ),
    quotesOf: () => Promise.resolve([]),
  };
  const react = async (accountId: string, kind: MessageReactionKind, present = true) => {
    const plan = await planReaction(store, null, {
      scopeId: 'chat',
      messageId: 'm1',
      accountId,
      kind,
      present,
      now: new Date(0),
    });
    if (plan.kind !== 'ok') return plan.kind;
    if (plan.changed) await plan.apply();
    return plan.changed ? 'changed' : 'same';
  };
  const seenBy = async (viewerAccountId: string, emojiReactions = true) => {
    const message = { sequence: 1, replyToSequence: null };
    const extras = await readExtras(store, null, { scopeId: 'chat', viewerAccountId, emojiReactions }, [message]);
    return (extrasOf(message, extras).reactions ?? []).map(({ kind, mine, people }) => [kind, mine, people.length]);
  };
  return { react, seenBy };
}
/** Twenty that exist, each different. */
const twenty = Array.from({ length: MAX_REACTION_KINDS }, (_, n) => String.fromCodePoint(0x1f600 + n));

describe('a reaction with any emoji (D-516)', () => {
  it('is put on and taken off like the five, and a repeat changes nothing', async () => {
    const { react, seenBy } = chat();
    expect(await react('asha', '🎉')).toBe('changed');
    expect(await react('asha', '🎉')).toBe('same');
    expect(await react('ravi', '🎉')).toBe('changed');
    expect(await react('asha', ':party-parrot:')).toBe('changed');
    expect(await seenBy('asha')).toEqual([
      [':party-parrot:', true, 1],
      ['🎉', true, 2],
    ]);
    expect(await react('asha', '🎉', false)).toBe('changed');
    expect(await seenBy('asha')).toEqual([
      [':party-parrot:', true, 1],
      ['🎉', false, 1],
    ]);
  });

  it('has to be an emoji that exists: two letters that are no flag would be words', async () => {
    const { react } = chat();
    for (const kind of ['🇫🇺', '🇽🇽', '😀‍😀', '❤️‍😀'])
      expect([kind, await react('asha', kind)]).toEqual([kind, 'unavailable']);
    for (const kind of ['🇮🇳', '🏴󠁧󠁢󠁥󠁮󠁧󠁿', '❤️', '1️⃣', '👍🏽', '👩‍🚀'])
      expect([kind, await react('asha', kind)]).toEqual([kind, 'changed']);
  });

  it('is one of at most twenty on a message, and one that is there can always be joined and left', async () => {
    const { react, seenBy } = chat(twenty.map((kind) => ['asha', kind] as const));
    expect(await react('ravi', '🎉')).toBe('unavailable');
    expect(await react('ravi', 'heart')).toBe('unavailable');
    expect(await react('ravi', twenty[0]!)).toBe('changed');
    expect(await react('asha', twenty[1]!, false)).toBe('changed');
    expect(await react('ravi', '🎉')).toBe('changed');
    expect(await seenBy('ravi')).toHaveLength(MAX_REACTION_KINDS);
  });

  it('is never sent as more than twenty, even if two people added the last ones at the same moment', async () => {
    const { seenBy } = chat([...twenty, '🎉', 'heart'].map((kind) => ['asha', kind] as const));
    const seen = await seenBy('ravi');
    expect(seen).toHaveLength(MAX_REACTION_KINDS);
    expect(seen[0]).toEqual(['heart', false, 1]);
  });

  it('is left out for a page that does not say it can draw it', async () => {
    const { seenBy } = chat([
      ['asha', '🎉'],
      ['asha', 'heart'],
      ['ravi', 'spark'],
    ]);
    expect(await seenBy('asha', false)).toEqual([
      ['spark', false, 1],
      ['heart', true, 1],
    ]);
    expect(await seenBy('asha')).toEqual([
      ['spark', false, 1],
      ['heart', true, 1],
      ['🎉', true, 1],
    ]);
  });
});
