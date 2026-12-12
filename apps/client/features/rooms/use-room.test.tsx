import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { act, renderHook, waitFor } from '@testing-library/react-native';
import type { ReactNode } from 'react';
import { TALK_QUERY_KEY, announceBlocksChanged, type AccountScope } from '@knowscroll/client-core';
import { useRoom, useRoomChannels, useRoomDiscussion, useRoomFeed, useRoomMembers, useRoomTopics } from './use-room';

let mockFocused = true;
jest.mock('expo-router', () => ({ useIsFocused: () => mockFocused }));
jest.mock('../../platform/command-id', () => {
  let next = 40000;
  return { newCommandId: () => `0199c000-0000-7000-8000-${(next++).toString(16).padStart(12, '0')}` };
});

const id = (n: number) => `0199c000-0000-7000-8000-${n.toString(16).padStart(12, '0')}`;
const asha = { kind: 'person' as const, personId: id(10), handle: 'ci.asha', displayName: 'Asha fixture' };
const room = {
  roomId: id(1),
  name: 'Machine learning room',
  description: 'How computers learn.',
  topic: { kind: 'system' as const, id: 'machine-learning', label: 'Machine learning' },
  kind: 'library' as const,
  joinRule: 'open' as const,
  status: 'open' as const,
};

/** An open discussion's scope: a real query cache, and a server that counts how it is read. */
function openScope() {
  const queryClient = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  const reads = { snapshots: 0, changes: 0 };
  const scope = {
    active: true,
    id: 'scope-1',
    queryClient,
    queryKey: (...parts: (string | number)[]) => ['scope', 'scope-1', ...parts],
    api: {
      rooms: {
        readDiscussion: () => {
          reads.snapshots++;
          return Promise.resolve({
            status: 'ready',
            room,
            role: 'member',
            you: asha,
            discussion: { discussionId: id(2), title: 'Topic', pinned: false },
            canPost: true,
            inhabitants: [],
            latestMessageSequence: 0,
            messages: [],
            limit: 30,
            history: { kind: 'end' },
            catchUpCursor: `krc1_${'A'.repeat(26)}`,
          });
        },
        changes: () => {
          reads.changes++;
          return Promise.resolve({
            status: 'ready',
            changes: [],
            continuation: { kind: 'caught_up', cursor: `krc1_${'A'.repeat(26)}` },
          });
        },
      },
    },
  } as unknown as AccountScope;
  const wrapper = ({ children }: { children: ReactNode }) => (
    <QueryClientProvider client={queryClient}>{children}</QueryClientProvider>
  );
  return { scope, reads, wrapper };
}

describe('an open room discussion and the person’s blocks', () => {
  it('takes a fresh snapshot, not only a catch-up, when a block or unblock is accepted while it is open', async () => {
    const { scope, reads, wrapper } = openScope();
    const hook = await renderHook(() => useRoomDiscussion(scope, id(1), id(2)), { wrapper });
    await waitFor(() => expect(hook.result.current.state.phase).toBe('ready'));
    expect(reads.snapshots).toBe(1);

    await act(() => {
      announceBlocksChanged(scope);
    });
    await waitFor(() => {
      expect(reads.snapshots).toBe(2);
    });
    await act(() => {
      announceBlocksChanged(scope);
    });
    await waitFor(() => {
      expect(reads.snapshots).toBe(3);
    });
    await hook.unmount();
  });

  it('does not read afresh for blocks that were announced before it opened', async () => {
    const { scope, reads, wrapper } = openScope();
    announceBlocksChanged(scope);
    const hook = await renderHook(() => useRoomDiscussion(scope, id(1), id(2)), { wrapper });
    await waitFor(() => expect(hook.result.current.state.phase).toBe('ready'));
    expect(reads.snapshots).toBe(1);
    await hook.unmount();
  });
});

describe('an open room and who is here', () => {
  const view = (status: 'member' | 'preview') =>
    status === 'member'
      ? {
          status,
          room,
          role: 'member',
          hasModerator: false,
          inhabitants: [],
          general: {
            discussionId: id(2),
            kind: 'general',
            title: 'General',
            pinned: false,
            lastActivityAt: '2026-10-24T08:00:00.000Z',
            replyCount: 0,
          },
          discussions: [],
          canPost: true,
          you: { aiLevel: 'lively', keepOut: false },
          here: { faces: [{ person: asha, you: true }] },
          memberTotal: 1,
          limits: {
            asked: { perPersonPerHour: 10, perRoomPerDay: 80 },
            unprompted: {
              humanMessagesPerTurn: 3,
              perHour: 8,
              turnsPerMessage: 0.34,
              turnsPerPersonHour: 2,
              explainerPerHour: 4,
              skepticPerHour: 3,
            },
            feed: { postsPerDay: 3, restHours: 6, memberPostsPerDay: 3 },
          },
        }
      : { status, room, hasModerator: false, inhabitants: [], invited: false, join: { allowed: true } };

  function roomScope(status: 'member' | 'preview') {
    const queryClient = new QueryClient({ defaultOptions: { queries: { retry: false } } });
    const presence: string[] = [];
    const watching = { current: 0 };
    const scope = {
      active: true,
      id: 'scope-1',
      queryClient,
      queryKey: (...parts: (string | number)[]) => ['scope', 'scope-1', ...parts],
      watchRoom: () => {
        watching.current += 1;
        return () => {
          watching.current -= 1;
        };
      },
      api: {
        rooms: {
          read: () => Promise.resolve(view(status)),
          presence: (input: { state: string }) => {
            presence.push(input.state);
            return Promise.resolve({});
          },
        },
      },
    } as unknown as AccountScope;
    const wrapper = ({ children }: { children: ReactNode }) => (
      <QueryClientProvider client={queryClient}>{children}</QueryClientProvider>
    );
    return { scope, presence, watching, wrapper };
  }

  it('says the room is open and listens for its hints while a member has it open, and says away when they leave', async () => {
    const { scope, presence, watching, wrapper } = roomScope('member');
    const hook = await renderHook(() => useRoom(scope, id(1)), { wrapper });
    await waitFor(() => expect(hook.result.current.state.phase).toBe('member'));
    await waitFor(() => expect(presence).toEqual(['here']));
    expect(watching.current).toBe(1);
    await hook.unmount();
    expect(presence).toEqual(['here', 'away']);
    expect(watching.current).toBe(0);
  });

  it('says nothing about being in a room it is only previewing', async () => {
    const { scope, presence, watching, wrapper } = roomScope('preview');
    const hook = await renderHook(() => useRoom(scope, id(1)), { wrapper });
    await waitFor(() => expect(hook.result.current.state.phase).toBe('preview'));
    await hook.unmount();
    expect(presence).toEqual([]);
    expect(watching.current).toBe(0);
  });
});

describe('a room screen that is not in front', () => {
  /** A scope that counts how often the feed and the topics are read. */
  function countingScope() {
    const queryClient = new QueryClient({ defaultOptions: { queries: { retry: false } } });
    const reads = { feed: 0, topics: 0 };
    const scope = {
      active: true,
      id: 'scope-2',
      queryClient,
      queryKey: (...parts: (string | number)[]) => ['scope', 'scope-2', ...parts],
      api: {
        rooms: {
          feed: () => {
            reads.feed++;
            return Promise.resolve({ status: 'unavailable' });
          },
          topics: () => {
            reads.topics++;
            return Promise.resolve({ status: 'ready', topics: [] });
          },
        },
      },
    } as unknown as AccountScope;
    return { scope, reads, queryClient };
  }

  it('is not polled for the feed while a discussion is over the room, and is read once when shown again', async () => {
    jest.useFakeTimers();
    try {
      const { scope, reads, queryClient } = countingScope();
      const wrapper = ({ children }: { children: ReactNode }) => (
        <QueryClientProvider client={queryClient}>{children}</QueryClientProvider>
      );
      const hook = await renderHook(() => useRoomFeed(scope, id(1)), { wrapper });
      await waitFor(() => expect(reads.feed).toBe(1));
      // Open, it asks again on the slow poll.
      await act(() => jest.advanceTimersByTimeAsync(20_500));
      expect(reads.feed).toBe(2);

      mockFocused = false;
      await hook.rerender({});
      await act(() => jest.advanceTimersByTimeAsync(120_000));
      expect(reads.feed).toBe(2);

      mockFocused = true;
      await hook.rerender({});
      await waitFor(() => expect(reads.feed).toBe(3));
    } finally {
      mockFocused = true;
      jest.useRealTimers();
    }
  });

  it('keeps its topics list and reads it once, afresh, when its tab is shown again', async () => {
    const { scope, reads } = countingScope();
    const hook = await renderHook(
      ({ paused, key }: { paused: boolean; key: object }) =>
        useRoomTopics(scope, id(1), { sort: 'hot', tag: undefined, refreshKey: key, enabled: true, paused }),
      { initialProps: { paused: false, key: {} } },
    );
    await waitFor(() => expect(reads.topics).toBe(1));
    // Hidden, a new room read (a new key) changes nothing.
    await hook.rerender({ paused: true, key: {} });
    await hook.rerender({ paused: true, key: {} });
    expect(reads.topics).toBe(1);
    await hook.rerender({ paused: false, key: {} });
    await waitFor(() => expect(reads.topics).toBe(2));
  });
});

describe('the channel list and the people of an open room', () => {
  const personRef = (n: number, name: string) => ({
    kind: 'person' as const,
    personId: id(n),
    handle: `ci.${name.toLowerCase()}`,
    displayName: name,
  });
  /** A scope that counts how often the list and the people are read. */
  function listScope() {
    const queryClient = new QueryClient({ defaultOptions: { queries: { retry: false } } });
    const reads = { channels: 0, people: 0 };
    const scope = {
      active: true,
      id: 'scope-3',
      queryClient,
      queryKey: (...parts: (string | number)[]) => ['scope', 'scope-3', ...parts],
      api: {
        rooms: {
          channels: () => {
            reads.channels++;
            return Promise.resolve({
              status: 'ready',
              roomId: id(1),
              channels: [
                {
                  discussionId: id(2),
                  kind: 'general',
                  title: 'General',
                  isNew: false,
                  lastActivityAt: '2026-10-24T08:00:00.000Z',
                },
              ],
              threads: { rows: [], total: 0 },
            });
          },
          people: () => {
            reads.people++;
            return Promise.resolve({
              status: 'ready',
              roomId: id(1),
              here: [{ person: personRef(10, 'Asha'), you: true }],
              residents: [],
              memberCount: 1,
            });
          },
        },
      },
    } as unknown as AccountScope;
    const wrapper = ({ children }: { children: ReactNode }) => (
      <QueryClientProvider client={queryClient}>{children}</QueryClientProvider>
    );
    return { scope, reads, queryClient, wrapper };
  }

  it('reads the list and the people, and reads them again when the room says something changed', async () => {
    const { scope, reads, queryClient, wrapper } = listScope();
    const hook = await renderHook(
      () => ({ list: useRoomChannels(scope, id(1), true), people: useRoomMembers(scope, id(1), true) }),
      {
        wrapper,
      },
    );
    await waitFor(() => expect(hook.result.current.list.state.phase).toBe('ready'));
    await waitFor(() => expect(hook.result.current.people.state.phase).toBe('ready'));
    expect([reads.channels, reads.people]).toEqual([1, 1]);
    // The room's hint marks the room's queries stale; the list and the people sit under that key.
    await act(async () => {
      await queryClient.invalidateQueries({ queryKey: scope.queryKey(TALK_QUERY_KEY, 'room', id(1)) });
    });
    await waitFor(() => expect([reads.channels, reads.people]).toEqual([2, 2]));
    await hook.unmount();
  });

  it('reads nothing for a room the person is only previewing', async () => {
    const { scope, reads, wrapper } = listScope();
    const hook = await renderHook(
      () => ({ list: useRoomChannels(scope, id(1), false), people: useRoomMembers(scope, id(1), false) }),
      { wrapper },
    );
    await act(() => Promise.resolve());
    expect([reads.channels, reads.people]).toEqual([0, 0]);
    await hook.unmount();
  });

  it('is not read again by the slow poll while a discussion is over the room', async () => {
    jest.useFakeTimers();
    try {
      const { scope, reads, wrapper } = listScope();
      const hook = await renderHook(() => useRoomChannels(scope, id(1), true), { wrapper });
      await waitFor(() => expect(reads.channels).toBe(1));
      mockFocused = false;
      await hook.rerender({});
      await act(() => jest.advanceTimersByTimeAsync(120_000));
      expect(reads.channels).toBe(1);
    } finally {
      mockFocused = true;
      jest.useRealTimers();
    }
  });
});
