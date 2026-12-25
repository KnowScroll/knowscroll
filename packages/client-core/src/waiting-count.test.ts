import { describe, expect, it } from 'vitest';
import type { DirectConversationSummary, RoomListItem, ThreadSummary } from '@knowscroll/contracts';
import { waitingCount } from './waiting-count';

const id = (n: number) => `0199a000-0000-7000-8000-${n.toString(16).padStart(12, '0')}`;
const person = (n: number) => ({ kind: 'person' as const, personId: id(n), handle: `p.${n}`, displayName: `P ${n}` });
const own = { readThroughSequence: 0, muted: false };
const says = (author: ReturnType<typeof person>) => ({
  messageId: id(900),
  sequence: 1,
  status: 'available' as const,
  author,
  recordedAt: '2026-12-16T08:00:00.000Z',
  body: { kind: 'text' as const, text: 'hello' },
});

const chat = (n: number, patch: object = {}) =>
  ({
    conversation: { conversationId: id(n), membershipId: id(n + 1), membershipRevision: 1 },
    peer: person(1),
    latestMessageSequence: 1,
    lastMessage: says(person(1)),
    own,
    ...patch,
  }) as DirectConversationSummary;

const thread = (n: number, patch: object = {}) =>
  ({
    thread: { threadId: id(n), membershipId: id(n + 1), membershipRevision: 1 },
    root: { status: 'unavailable', target: { assetId: id(5), assetRevision: 1 } },
    state: 'joined',
    ownPersonId: id(99),
    people: [person(1)],
    latestMessageSequence: 1,
    lastMessage: says(person(1)),
    own,
    lastActivityAt: '2026-12-16T08:00:00.000Z',
    ...patch,
  }) as ThreadSummary;

const room = (n: number, patch: object = {}) =>
  ({ room: { roomId: id(n) }, standing: 'member', notify: 'all', ...patch }) as RoomListItem;

const nothing = { chats: [], threads: [], rooms: [], open: undefined };

describe('waitingCount', () => {
  it('is nothing for an empty Talk', () => {
    expect(waitingCount(nothing)).toBe(0);
  });

  it('counts each chat, thread and room with something new once', () => {
    const chats = [chat(20), chat(30, { own: { readThroughSequence: 1, muted: false } })];
    const threads = [thread(40), thread(50, { lastMessage: says(person(99)) })];
    const rooms = [room(60, { unread: 12 }), room(70, { notify: 'mentions', mentions: 2 }), room(80, { unread: 0 })];
    expect(waitingCount({ ...nothing, chats })).toBe(1);
    expect(waitingCount({ ...nothing, threads })).toBe(1);
    expect(waitingCount({ ...nothing, rooms })).toBe(2);
    expect(waitingCount({ ...nothing, chats, threads, rooms })).toBe(4);
  });

  it('counts an invitation to a thread, which waits for an answer', () => {
    expect(waitingCount({ ...nothing, threads: [thread(40, { state: 'invited', latestMessageSequence: 0 })] })).toBe(1);
  });

  it('leaves out what is muted, and the one that is open', () => {
    const muted = { own: { readThroughSequence: 0, muted: true } };
    expect(waitingCount({ ...nothing, chats: [chat(20, muted)], threads: [thread(40, muted)] })).toBe(0);
    expect(waitingCount({ ...nothing, chats: [chat(20), chat(30)], open: id(20) })).toBe(1);
    expect(waitingCount({ ...nothing, threads: [thread(40)], open: id(40) })).toBe(0);
  });
});
