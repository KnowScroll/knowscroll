import { dayLabel } from '@knowscroll/client-core';
import type { ConversationMessage, ThreadSummary } from '@knowscroll/contracts';
import { sharedHere, sharedLine } from './shared-here';

const id = (n: number) => `0199a000-0000-7000-8000-${n.toString(16).padStart(12, '0')}`;
const me = { kind: 'person' as const, personId: id(1), handle: 'ci.asha', displayName: 'Asha' };
const peer = { kind: 'person' as const, personId: id(2), handle: 'ci.ravi', displayName: 'Ravi' };
const card = (sequence: number, author: typeof me, title: string, status: 'available' | 'unavailable' = 'available') =>
  ({
    messageId: id(100 + sequence),
    sequence,
    status: 'available',
    author,
    recordedAt: `2026-10-2${String(sequence)}T08:00:00.000Z`,
    body: {
      kind: 'content',
      content:
        status === 'available'
          ? {
              status: 'available',
              target: { assetId: id(300 + sequence), assetRevision: 1 },
              metadata: { kind: sequence % 2 === 0 ? 'reel' : 'scroll', title, summary: '', language: 'en' },
            }
          : { status: 'unavailable', target: { assetId: id(300 + sequence), assetRevision: 1 } },
    },
  }) as unknown as ConversationMessage;
const words = (sequence: number, author: typeof me): ConversationMessage =>
  ({
    messageId: id(100 + sequence),
    sequence,
    status: 'available',
    author,
    recordedAt: '2026-10-21T08:00:00.000Z',
    body: { kind: 'text', text: 'hello' },
  }) as unknown as ConversationMessage;

const meera = { kind: 'person' as const, personId: id(3), handle: 'ci.meera', displayName: 'Meera' };
const thread = (n: number, people: readonly (typeof me)[], patch: object = {}) =>
  ({
    thread: { threadId: id(n), membershipId: id(n + 1), membershipRevision: 1 },
    name: `Thread ${String(n)}`,
    root: { status: 'unavailable', target: { assetId: id(400), assetRevision: 1 } },
    state: 'joined',
    ownPersonId: me.personId,
    people,
    latestMessageSequence: 0,
    own: { readThroughSequence: 0, muted: false },
    lastActivityAt: '2026-10-22T08:00:00.000Z',
    ...patch,
  }) as unknown as ThreadSummary;
const now = new Date('2026-10-23T12:00:00.000Z');

describe('what was shared in a conversation', () => {
  it('lists the cards that were sent, newest first, saying who sent each and when', () => {
    // As this machine's language writes it: "21 Oct" or "Oct 21".
    const day = dayLabel(new Date('2026-10-21T08:00:00.000Z'), now);
    const shared = sharedHere([card(1, peer, 'Tides'), words(2, me), card(3, me, 'The edge')], peer, []);
    expect(shared.map((entry) => [entry.title, sharedLine(entry, now)])).toEqual([
      ['The edge', 'Scroll · from you · today'],
      ['Tides', `Scroll · from Ravi · ${day}`],
    ]);
  });

  it('puts the threads both people are in among them, by when something last happened there', () => {
    const both = thread(500, [peer, meera]);
    const shared = sharedHere([card(1, peer, 'Tides'), card(3, me, 'The edge')], peer, [
      both,
      thread(510, [meera]),
      thread(520, [peer], { state: 'invited' }),
    ]);
    expect(shared.map((entry) => entry.title)).toEqual(['The edge', 'Thread 500', 'Tides']);
    expect(sharedLine(shared[1]!, now)).toBe('Thread · you, Ravi and Meera');
    expect(shared[1]).toMatchObject({ kind: 'thread', thread: both.thread, assetId: id(400) });
  });

  it('lists something that was sent twice once, where it was sent last', () => {
    const again = { ...card(3, me, 'Tides'), body: (card(1, peer, 'Tides') as { body: object }).body };
    const shared = sharedHere([card(1, peer, 'Tides'), again as ConversationMessage], peer, []);
    expect(shared.map((entry) => sharedLine(entry, now))).toEqual(['Scroll · from you · today']);
  });

  it('leaves out a card that is gone, and lists nothing for a chat with no cards', () => {
    expect(sharedHere([card(1, peer, 'x', 'unavailable'), words(2, me)], peer, [])).toEqual([]);
    expect(sharedHere([], peer, [])).toEqual([]);
  });
});
