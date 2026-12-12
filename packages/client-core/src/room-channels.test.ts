import { ORPCError } from '@orpc/client';
import { describe, expect, it } from 'vitest';
import { problemDetails, type RoomChannelRow, type RoomChannels } from '@knowscroll/contracts';
import type { AccountScope } from './account-scope';
import { channelLine, createRoomChannels, shortAgo } from './room-channels';

const id = (n: number) => `0199d000-0000-7000-8000-${n.toString(16).padStart(12, '0')}`;
const roomId = id(1);
const NOW = new Date('2026-12-11T12:00:00.000Z');
const minutesAgo = (minutes: number) => new Date(NOW.getTime() - minutes * 60_000).toISOString();
const forbidden = () =>
  new ORPCError('SHARING_UNAVAILABLE', { status: 403, data: problemDetails('SHARING_UNAVAILABLE') });

type Handler = (input: never) => Promise<unknown>;
function scopeOf(rooms: Record<string, Handler>): AccountScope & { calls: { name: string; input: unknown }[] } {
  const calls: { name: string; input: unknown }[] = [];
  const wrapped = Object.fromEntries(
    Object.entries(rooms).map(([name, handler]) => [
      name,
      (input: never) => {
        calls.push({ name, input });
        return handler(input);
      },
    ]),
  );
  return { active: true, api: { rooms: wrapped }, calls } as unknown as AccountScope & {
    calls: { name: string; input: unknown }[];
  };
}
let counter = 100;
const newId = () => id(counter++);

const row = (n: number, patch: Partial<RoomChannelRow> = {}): RoomChannelRow => ({
  discussionId: id(n),
  kind: 'topic',
  title: `Row ${String(n)}`,
  isNew: false,
  lastActivityAt: minutesAgo(5),
  ...patch,
});
const ready = (patch: Partial<Extract<RoomChannels, { status: 'ready' }>> = {}): RoomChannels => ({
  version: 'rooms.v1',
  readId: id(9),
  scope: { accountId: id(2), privacyEpoch: 1 },
  status: 'ready',
  roomId,
  channels: [row(10, { kind: 'general', title: 'General', isNew: true }), row(11, { kind: 'feed', title: 'Feed' })],
  threads: { rows: [row(12, { kind: 'scroll', isNew: true })], total: 1 },
  ...patch,
});

describe('the words under a row', () => {
  it('says how long ago in the few characters a row has room for', () => {
    expect(shortAgo(30_000)).toBe('now');
    expect(shortAgo(12 * 60_000)).toBe('12 min');
    expect(shortAgo(3 * 3_600_000)).toBe('3 h');
    expect(shortAgo(49 * 3_600_000)).toBe('2 d');
  });

  it('gives General no line and every other row one small line of facts, never prose', () => {
    expect(channelLine(row(1, { kind: 'general' }), NOW)).toBeUndefined();
    expect(
      channelLine(
        row(2, { kind: 'feed', lastReplyBy: { name: 'Nova', ai: true }, lastActivityAt: minutesAgo(12) }),
        NOW,
      ),
    ).toBe('Nova posted a find · 12 min');
    expect(
      channelLine(
        row(3, { kind: 'feed', lastReplyBy: { name: 'Asha', ai: false }, lastActivityAt: minutesAgo(180) }),
        NOW,
      ),
    ).toBe('Asha posted · 3 h');
    expect(channelLine(row(4, { kind: 'pinned' }), NOW)).toBe('pinned');
    expect(channelLine(row(5, { kind: 'pinned', replyCount: 4 }), NOW)).toBe('pinned · 4 replies');
    expect(channelLine(row(6, { kind: 'topic', replyCount: 1 }), NOW)).toBe('1 reply');
    expect(channelLine(row(7, { kind: 'topic', replyCount: 0 }), NOW)).toBe('no replies yet');
  });

  it('names a thread on a Scroll or a Reel and says who spoke last', () => {
    const scroll = (kind: 'scroll' | 'reel') =>
      row(8, {
        kind: 'scroll',
        replyCount: 6,
        lastReplyBy: { name: 'Kenji', ai: false },
        root: {
          status: 'available',
          target: { assetId: id(30), assetRevision: 1 },
          metadata: { kind, title: 'How Stars Age', summary: '', language: 'en' },
        },
      });
    expect(channelLine(scroll('scroll'), NOW)).toBe('Scroll · 6 replies · Kenji last');
    expect(channelLine(scroll('reel'), NOW)).toBe('Reel · 6 replies · Kenji last');
  });

  it('says a question waits for an answer, and a debate when it closes', () => {
    expect(channelLine(row(1, { kind: 'question', waiting: true, replyCount: 0 }), NOW)).toBe(
      'question · waiting for an answer',
    );
    expect(channelLine(row(2, { kind: 'question', replyCount: 3 }), NOW)).toBe('question · 3 replies');
    const in2Days = new Date(NOW.getTime() + 2 * 86_400_000 - 60_000).toISOString();
    expect(channelLine(row(3, { kind: 'debate', closesAt: in2Days }), NOW)).toBe('debate · closes in 2 days');
    const in5Hours = new Date(NOW.getTime() + 5 * 3_600_000).toISOString();
    expect(channelLine(row(4, { kind: 'debate', closesAt: in5Hours }), NOW)).toBe('debate · closes in 5 h');
    expect(channelLine(row(5, { kind: 'debate', closesAt: minutesAgo(1), replyCount: 2 }), NOW)).toBe(
      'debate · 2 replies',
    );
  });
});

describe('reading the list', () => {
  it('reads the room’s channels and keeps the answer', async () => {
    const scope = scopeOf({ channels: () => Promise.resolve(ready()) });
    const controller = createRoomChannels({ scope, roomId, newId });
    expect(controller.getState().phase).toBe('loading');
    await controller.load();
    expect(controller.getState()).toMatchObject({ phase: 'ready', offline: false });
    expect(controller.getState().view?.channels.map((entry) => entry.kind)).toEqual(['general', 'feed']);
    expect(scope.calls[0]).toMatchObject({ name: 'channels', input: { roomId } });
  });

  it('says a room that is not there is unavailable, and an unreachable one failed, then offline once it has an answer', async () => {
    const gone = createRoomChannels({ scope: scopeOf({ channels: () => Promise.reject(forbidden()) }), roomId, newId });
    await gone.load();
    expect(gone.getState().phase).toBe('unavailable');
    let reachable = false;
    const flaky = createRoomChannels({
      scope: scopeOf({ channels: () => (reachable ? Promise.resolve(ready()) : Promise.reject(new Error('net'))) }),
      roomId,
      newId,
    });
    await flaky.load();
    expect(flaky.getState()).toMatchObject({ phase: 'failed', offline: true });
    reachable = true;
    await flaky.load();
    reachable = false;
    await flaky.load();
    expect(flaky.getState()).toMatchObject({ phase: 'ready', offline: true });
  });

  it('tells its listeners when the answer changes, and stops when the scope ends', async () => {
    const scope = scopeOf({ channels: () => Promise.resolve(ready()) });
    const controller = createRoomChannels({ scope, roomId, newId });
    let heard = 0;
    const stop = controller.subscribe(() => (heard += 1));
    await controller.load();
    expect(heard).toBe(1);
    stop();
    await controller.load();
    expect(heard).toBe(1);
    (scope as { active: boolean }).active = false;
    const before = controller.getState();
    await controller.load();
    expect(controller.getState()).toBe(before);
  });
});

describe('marking a channel read', () => {
  const settled = () => {
    let resolve: (value: unknown) => void = () => undefined;
    const promise = new Promise((done) => {
      resolve = done;
    });
    return { promise, resolve };
  };

  it('clears the dot at once and tells the server how far the person has read', async () => {
    const mark = settled();
    const scope = scopeOf({
      channels: () => Promise.resolve(ready()),
      markRead: () => mark.promise,
    });
    const controller = createRoomChannels({ scope, roomId, newId });
    await controller.load();
    const done = controller.markRead(id(10), 7);
    // The dot is gone before the server has answered.
    expect(controller.getState().view?.channels[0]?.isNew).toBe(false);
    expect(controller.getState().view?.threads.rows[0]?.isNew).toBe(true);
    mark.resolve({});
    await done;
    expect(scope.calls.find((call) => call.name === 'markRead')?.input).toMatchObject({
      roomId,
      discussionId: id(10),
      throughSequence: 7,
    });
  });

  it('clears a thread’s dot the same way, and sends nothing twice for the same place', async () => {
    const scope = scopeOf({ channels: () => Promise.resolve(ready()), markRead: () => Promise.resolve({}) });
    const controller = createRoomChannels({ scope, roomId, newId });
    await controller.load();
    await controller.markRead(id(12), 4);
    await controller.markRead(id(12), 4);
    await controller.markRead(id(12), 3);
    expect(controller.getState().view?.threads.rows[0]?.isNew).toBe(false);
    expect(scope.calls.filter((call) => call.name === 'markRead')).toHaveLength(1);
    // A later message moves the mark on.
    await controller.markRead(id(12), 5);
    expect(scope.calls.filter((call) => call.name === 'markRead')).toHaveLength(2);
  });

  it('sends the place again when the dot came back for it, as it does for a reply under a Feed post', async () => {
    const scope = scopeOf({ channels: () => Promise.resolve(ready()), markRead: () => Promise.resolve({}) });
    const controller = createRoomChannels({ scope, roomId, newId });
    await controller.load();
    await controller.markRead(id(10), 7);
    await controller.load();
    expect(controller.getState().view?.channels[0]?.isNew).toBe(true);
    await controller.markRead(id(10), 7);
    expect(scope.calls.filter((call) => call.name === 'markRead')).toHaveLength(2);
    expect(controller.getState().view?.channels[0]?.isNew).toBe(false);
  });

  it('keeps the dot away while its mark is on the way, even when a read that started earlier still says new', async () => {
    const mark = settled();
    const scope = scopeOf({ channels: () => Promise.resolve(ready()), markRead: () => mark.promise });
    const controller = createRoomChannels({ scope, roomId, newId });
    await controller.load();
    const done = controller.markRead(id(10), 7);
    await controller.load();
    expect(controller.getState().view?.channels[0]?.isNew).toBe(false);
    mark.resolve({});
    await done;
  });

  it('believes the server again once it has kept the mark: a new message after it brings the dot back', async () => {
    const scope = scopeOf({ channels: () => Promise.resolve(ready()), markRead: () => Promise.resolve({}) });
    const controller = createRoomChannels({ scope, roomId, newId });
    await controller.load();
    await controller.markRead(id(10), 7);
    expect(controller.getState().view?.channels[0]?.isNew).toBe(false);
    // The read that comes after the mark is the server's word: someone wrote again.
    await controller.load();
    expect(controller.getState().view?.channels[0]?.isNew).toBe(true);
  });

  it('does not hold a dot away for a mark the server never got', async () => {
    const scope = scopeOf({
      channels: () => Promise.resolve(ready()),
      markRead: () => Promise.reject(new Error('net')),
    });
    const controller = createRoomChannels({ scope, roomId, newId });
    await controller.load();
    await controller.markRead(id(10), 7);
    await controller.load();
    expect(controller.getState().view?.channels[0]?.isNew).toBe(true);
    // And the same mark is tried again the next time the channel is shown.
    await controller.markRead(id(10), 7);
    expect(scope.calls.filter((call) => call.name === 'markRead')).toHaveLength(2);
  });
});
