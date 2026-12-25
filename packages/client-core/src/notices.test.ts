import { QueryClient } from '@tanstack/react-query';
import { describe, expect, it, vi } from 'vitest';
import type { Notice, RoomListItem } from '@knowscroll/contracts';
import type { AccountScope } from './account-scope';
import {
  NOTIFY_CHOICES,
  createNoticeBanner,
  markNoticesRead,
  noticeActorName,
  noticeBannerWords,
  noticesKey,
  notifyWords,
  readNotices,
  roomRowView,
} from './notices';
import { roomListKey } from './room';
import { listTime } from './talk-format';

const id = (n: number) => `0199c000-0000-7000-8000-${n.toString(16).padStart(12, '0')}`;
const roomA = id(1);
const roomB = id(2);
const omar = { kind: 'person' as const, personId: id(30), handle: 'ci.omar', displayName: 'Omar' };

function notice(n: number, patch: Partial<Notice> = {}): Notice {
  return {
    noticeId: id(100 + n),
    kind: 'mention',
    room: { roomId: roomA, name: 'Black Hole Hours' },
    discussionId: id(5),
    messageSequence: n,
    actor: omar,
    preview: '@Mira did Part 2 say how big the ring would look?',
    createdAt: `2026-12-12T08:0${String(n)}:00.000Z`,
    ...patch,
  };
}

function listItem(roomId: string, patch: Partial<RoomListItem> = {}): RoomListItem {
  return {
    room: {
      roomId,
      name: roomId === roomA ? 'Black Hole Hours' : 'Space room',
      description: 'Stars.',
      topic: { kind: 'system', id: 'astronomy', label: 'Astronomy' },
      kind: 'engine',
      status: 'open',
    },
    standing: 'member',
    notify: 'mentions',
    ...patch,
  };
}

function scopeOf(api: { read?: () => Promise<unknown>; markRead?: (input: never) => Promise<unknown> }) {
  const queryClient = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  const scope = {
    active: true,
    queryClient,
    queryKey: (...parts: readonly (string | number)[]) => ['scope', 'test', ...parts],
    api: {
      notices: {
        read: api.read ?? (() => Promise.resolve({ items: [] })),
        markRead: api.markRead ?? (() => Promise.resolve({ marked: 1 })),
      },
    },
  } as unknown as AccountScope;
  return { scope, queryClient };
}

describe('reading notices', () => {
  it('reads the newest page of the person’s own notices', async () => {
    const read = vi.fn(() => Promise.resolve({ items: [notice(2), notice(1)] }));
    const { scope } = scopeOf({ read });
    const items = await readNotices(scope, () => id(900));
    expect(items.map((item) => item.messageSequence)).toEqual([2, 1]);
    expect(read).toHaveBeenCalledWith({ version: 'notices.v1', readId: id(900) });
  });

  it('keeps the notices under Talk’s key, so a hint on the person’s inbox reads them again', () => {
    const { scope } = scopeOf({});
    expect(noticesKey(scope).slice(0, 3)).toEqual(['scope', 'test', 'talk']);
    expect(roomListKey(scope).slice(0, 3)).toEqual(['scope', 'test', 'talk']);
  });
});

describe('marking notices read', () => {
  it('clears the room’s mention badge and its notices at once, before the server answers', async () => {
    let finish: (value: unknown) => void = () => undefined;
    const markRead = vi.fn(() => new Promise((resolve) => (finish = resolve)));
    const { scope, queryClient } = scopeOf({ markRead });
    queryClient.setQueryData(roomListKey(scope), [listItem(roomA, { mentions: 2 }), listItem(roomB, { mentions: 1 })]);
    queryClient.setQueryData(noticesKey(scope), [
      notice(1),
      notice(2),
      notice(3, { room: { roomId: roomB, name: 'Space room' } }),
    ]);
    const done = markNoticesRead(scope, { kind: 'room', roomId: roomA });
    const rooms = queryClient.getQueryData<RoomListItem[]>(roomListKey(scope));
    expect(rooms?.map((item) => item.mentions)).toEqual([0, 1]);
    const notices = queryClient.getQueryData<Notice[]>(noticesKey(scope));
    expect(notices?.map((item) => item.readAt !== undefined)).toEqual([true, true, false]);
    expect(markRead).toHaveBeenCalledWith({
      version: 'notices.v1',
      target: { kind: 'room', roomId: roomA },
    });
    finish({ marked: 2 });
    expect(await done).toBe(true);
  });

  it('marks one notice read and takes one off its room’s badge', async () => {
    const markRead = vi.fn(() => Promise.resolve({ marked: 1 }));
    const { scope, queryClient } = scopeOf({ markRead });
    queryClient.setQueryData(roomListKey(scope), [listItem(roomA, { mentions: 2 })]);
    queryClient.setQueryData(noticesKey(scope), [notice(1), notice(2)]);
    expect(await markNoticesRead(scope, { kind: 'notice', noticeId: notice(2).noticeId })).toBe(true);
    expect(queryClient.getQueryData<RoomListItem[]>(roomListKey(scope))?.[0]?.mentions).toBe(1);
    expect(markRead).toHaveBeenCalledWith({
      version: 'notices.v1',
      target: { kind: 'notices', noticeIds: [notice(2).noticeId] },
    });
  });

  it('puts the badge back when the server cannot be reached', async () => {
    const { scope, queryClient } = scopeOf({ markRead: () => Promise.reject(new Error('offline')) });
    queryClient.setQueryData(roomListKey(scope), [listItem(roomA, { mentions: 2 })]);
    queryClient.setQueryData(noticesKey(scope), [notice(1), notice(2)]);
    expect(await markNoticesRead(scope, { kind: 'room', roomId: roomA })).toBe(false);
    expect(queryClient.getQueryData<RoomListItem[]>(roomListKey(scope))?.[0]?.mentions).toBe(2);
    expect(queryClient.getQueryData<Notice[]>(noticesKey(scope))?.every((item) => item.readAt === undefined)).toBe(
      true,
    );
  });

  it('does not ask the server when the room is known to have nothing unread', async () => {
    const markRead = vi.fn(() => Promise.resolve({ marked: 0 }));
    const { scope, queryClient } = scopeOf({ markRead });
    queryClient.setQueryData(roomListKey(scope), [listItem(roomA, { mentions: 0 })]);
    queryClient.setQueryData(noticesKey(scope), [notice(1, { readAt: '2026-12-12T09:00:00.000Z' })]);
    expect(await markNoticesRead(scope, { kind: 'room', roomId: roomA })).toBe(true);
    expect(markRead).not.toHaveBeenCalled();
  });

  it('asks when the list has not been read yet, so a deep link into a room still clears its mentions', async () => {
    const markRead = vi.fn(() => Promise.resolve({ marked: 1 }));
    const { scope } = scopeOf({ markRead });
    expect(await markNoticesRead(scope, { kind: 'room', roomId: roomA })).toBe(true);
    expect(markRead).toHaveBeenCalledTimes(1);
  });
});

describe('the banner', () => {
  it('stays quiet for what was already waiting when the app opened, and shows a mention that arrives later', () => {
    const banner = createNoticeBanner();
    expect(banner.observe([notice(1)], undefined)).toBeUndefined();
    expect(banner.observe([notice(1)], undefined)).toBeUndefined();
    expect(banner.observe([notice(2), notice(1)], undefined)?.noticeId).toBe(notice(2).noticeId);
  });

  it('never shows a notice about the room the person is in', () => {
    const banner = createNoticeBanner();
    banner.observe([], roomA);
    expect(banner.observe([notice(1)], roomA)).toBeUndefined();
    // Leaving the room does not bring it back: being there was reading it.
    expect(banner.observe([notice(1)], undefined)).toBeUndefined();
    expect(
      banner.observe([notice(2, { room: { roomId: roomB, name: 'Space room' } }), notice(1)], roomA)?.room.roomId,
    ).toBe(roomB);
  });

  it('shows one at a time, the next after the first is closed', () => {
    const banner = createNoticeBanner();
    banner.observe([], undefined);
    const both = [notice(2), notice(1)];
    expect(banner.observe(both, undefined)?.noticeId).toBe(notice(1).noticeId);
    expect(banner.observe(both, undefined)?.noticeId).toBe(notice(1).noticeId);
    banner.close(notice(1).noticeId);
    expect(banner.observe(both, undefined)?.noticeId).toBe(notice(2).noticeId);
    banner.close(notice(2).noticeId);
    expect(banner.observe(both, undefined)).toBeUndefined();
  });

  it('drops a notice that was read elsewhere, and shows only mentions', () => {
    const banner = createNoticeBanner();
    banner.observe([], undefined);
    const invite = notice(3, { kind: 'member_joined', discussionId: undefined, messageSequence: undefined });
    expect(banner.observe([invite, notice(1)], undefined)?.noticeId).toBe(notice(1).noticeId);
    const readElsewhere = { ...notice(1), readAt: '2026-12-12T09:00:00.000Z' };
    expect(banner.observe([invite, readElsewhere], undefined)).toBeUndefined();
  });
});

const invite = (n: number, patch: Partial<Notice> = {}): Notice =>
  notice(n, {
    kind: 'match_invite',
    discussionId: undefined,
    messageSequence: undefined,
    actor: undefined,
    preview: undefined,
    ...patch,
  });

describe('the banner for a match invitation', () => {
  it('shows an invitation that arrives, and never what was already waiting or a notice of someone joining', () => {
    const banner = createNoticeBanner();
    expect(banner.observe([invite(1)], undefined)).toBeUndefined();
    const joined = notice(3, { kind: 'member_joined', discussionId: undefined, messageSequence: undefined });
    expect(banner.observe([joined, invite(2), invite(1)], undefined)?.noticeId).toBe(invite(2).noticeId);
  });

  it('shows one while the person is in another room, whatever happens in the room they are in', () => {
    const banner = createNoticeBanner();
    banner.observe([], roomB);
    const items = [
      invite(2, { room: { roomId: id(9), name: 'Moon Hours' } }),
      notice(1, { room: { roomId: roomB, name: 'Space room' } }),
    ];
    // The mention is about the room the person is in, so it is not queued; the invitation is about a room they are not in yet.
    expect(banner.observe(items, roomB)?.kind).toBe('match_invite');
  });

  it('shows only the kinds it is asked for: the device switch for mentions never hides an invitation, nor the other way round', () => {
    const banner = createNoticeBanner();
    banner.observe([], undefined);
    const both = [invite(2), notice(1)];
    expect(banner.observe(both, undefined, ['match_invite'])?.kind).toBe('match_invite');
    banner.close(invite(2).noticeId);
    // The mention was never queued, so it does not come back when the switch for it is turned on.
    expect(banner.observe(both, undefined, ['mention', 'match_invite'])).toBeUndefined();
    const other = createNoticeBanner();
    other.observe([], undefined);
    expect(other.observe(both, undefined, ['mention'])?.kind).toBe('mention');
    expect(other.observe(both, undefined, [])).toBeUndefined();
  });

  it('says the invitation in its own words, and opens Talk where the invitation card is, never the forming room', () => {
    expect(noticeBannerWords(invite(1))).toEqual({
      label: 'Matched by KnowScroll',
      lead: 'You were matched into Black Hole Hours',
      words: undefined,
      action: 'You were matched into Black Hole Hours. Open Talk to answer the invitation to Black Hole Hours',
    });
    const then = new Date(notice(1).createdAt);
    expect(noticeBannerWords(notice(1), then)).toEqual({
      label: 'Black Hole Hours · now',
      lead: 'Omar mentioned you',
      words: '“@Mira did Part 2 say how big the ring would look?”',
      action:
        'Omar mentioned you: “@Mira did Part 2 say how big the ring would look?” Open Black Hole Hours at the message',
    });
    expect(noticeBannerWords(notice(1, { preview: undefined })).action).toBe(
      'Omar mentioned you. Open Black Hole Hours at the message',
    );
  });

  it('says when a mention was made, once that is not now any more', () => {
    const made = new Date(notice(1).createdAt);
    const later = new Date(made.getTime() + 5 * 60_000);
    expect(noticeBannerWords(notice(1), later).label).toBe(`Black Hole Hours · ${listTime(made, later)}`);
  });

  it('marks an invitation read in the cache when its banner is closed', async () => {
    const markRead = vi.fn(() => Promise.resolve({ marked: 1 }));
    const { scope, queryClient } = scopeOf({ markRead });
    queryClient.setQueryData(noticesKey(scope), [invite(1), notice(2)]);
    expect(await markNoticesRead(scope, { kind: 'notice', noticeId: invite(1).noticeId })).toBe(true);
    const after = queryClient.getQueryData<Notice[]>(noticesKey(scope));
    expect(after?.find((item) => item.kind === 'match_invite')?.readAt).toBeDefined();
    expect(after?.find((item) => item.kind === 'mention')?.readAt).toBeUndefined();
    expect(markRead).toHaveBeenCalledWith({
      version: 'notices.v1',
      target: { kind: 'notices', noticeIds: [invite(1).noticeId] },
    });
  });
});

describe('the banner, when a notice goes away', () => {
  it('drops a queued notice the server no longer lists (hidden message, room turned Off, blocked author)', () => {
    const banner = createNoticeBanner();
    banner.observe([], undefined);
    expect(banner.observe([notice(2), notice(1)], undefined)?.noticeId).toBe(notice(1).noticeId);
    // The first is no longer in the list at all: the next one shows, then none.
    expect(banner.observe([notice(2)], undefined)?.noticeId).toBe(notice(2).noticeId);
    expect(banner.observe([], undefined)).toBeUndefined();
  });
});

describe('words and badges', () => {
  it('says who mentioned the person', () => {
    expect(noticeActorName(notice(1))).toBe('Omar');
    expect(noticeActorName(notice(1, { actor: { kind: 'resident', residentId: 'r2', name: 'Rook' } }))).toBe('Rook');
    expect(noticeActorName(notice(1, { actor: undefined }))).toBe('Someone');
  });

  it('names the three choices, in the sheet and, shorter, in the menu', () => {
    expect(NOTIFY_CHOICES.map((choice) => choice.label)).toEqual([
      'All messages',
      'Only when someone mentions me',
      'Off',
    ]);
    expect(NOTIFY_CHOICES[1]?.hint).toBe('People and residents');
    expect(notifyWords('all')).toBe('All messages');
    expect(notifyWords('mentions')).toBe('Mentions');
    expect(notifyWords('off')).toBe('Off');
  });

  it('shows a mention count as "@ N" and an unread count with a cap, each with its spoken label', () => {
    expect(roomRowView(listItem(roomA, { notify: 'mentions', mentions: 2 }))).toEqual({
      mentions: { text: '@ 2', label: '2 mentions' },
      unread: undefined,
      muted: undefined,
    });
    expect(roomRowView(listItem(roomA, { notify: 'all', mentions: 1, unread: 99 }))).toEqual({
      mentions: { text: '@ 1', label: '1 mention' },
      unread: { text: '99+', label: '99+ new messages' },
      muted: undefined,
    });
    expect(roomRowView(listItem(roomA, { notify: 'all', unread: 1 })).unread).toEqual({
      text: '1',
      label: '1 new message',
    });
    expect(roomRowView(listItem(roomA, { notify: 'mentions', mentions: 99 })).mentions).toEqual({
      text: '@ 99+',
      label: '99+ mentions',
    });
  });

  it('shows nothing for a count of nought, and a muted mark for a room set to Off', () => {
    expect(roomRowView(listItem(roomA, { notify: 'all', unread: 0, mentions: 0 }))).toEqual({
      mentions: undefined,
      unread: undefined,
      muted: undefined,
    });
    expect(roomRowView(listItem(roomA, { notify: 'off' })).muted).toEqual({ label: 'notifications off' });
    expect(roomRowView({ ...listItem(roomA), standing: 'invited' })).toEqual({
      mentions: undefined,
      unread: undefined,
      muted: undefined,
    });
  });
});
