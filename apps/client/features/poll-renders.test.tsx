import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { act, renderHook } from '@testing-library/react-native';
import type { ReactNode } from 'react';
import type { AccountScope } from '@knowscroll/client-core';
import { useConversationThread } from './conversations/use-conversation-thread';
import { useRoom, useRoomChannels, useRoomDiscussion, useRoomFeed, useRoomMembers, useRoomSky } from './rooms/use-room';
import { useRoomWatch } from './rooms/use-watch';
import { useScenarioBoard } from './scenarios/use-scenarios';
import { useContentThread } from './threads/use-content-thread';
import { useThreadCalls } from './threads/use-thread-calls';
import { useThreadPlaces } from './threads/use-thread-places';

/**
 * Each of these hooks polls only to keep its controller fresh, and nobody reads the query's result. So a poll that changes
 * nothing in the controller must not draw the screen again, while it still asks at its own pace. Over the real hooks and
 * TanStack Query, with each controller replaced by one that never changes unless a test changes it.
 */
const mockReads = jest.fn();
const mockUnanswered: (() => void)[] = [];
const mockHeld: { state: object; listeners: Set<() => void> } = { state: {}, listeners: new Set() };
const mockPublish = (state: object) => {
  mockHeld.state = state;
  for (const listener of mockHeld.listeners) listener();
};
jest.mock('@knowscroll/client-core', () => {
  const read = () => {
    mockReads();
    // As over a network, the answer is not there yet when the question is asked: `advance` gives it.
    return new Promise<void>((resolve) => mockUnanswered.push(resolve));
  };
  const create = () => ({
    getState: () => mockHeld.state,
    subscribe: (listener: () => void) => {
      mockHeld.listeners.add(listener);
      return () => void mockHeld.listeners.delete(listener);
    },
    load: read,
    refresh: read,
    resnapshot: read,
    setActive: () => undefined,
    setPresence: () => Promise.resolve(),
  });
  return {
    ...jest.requireActual<object>('@knowscroll/client-core'),
    createConversationThread: create,
    createContentThread: create,
    createThreadPlaces: create,
    createThreadCalls: create,
    createScenarioBoard: create,
    createRoom: create,
    createRoomChannels: create,
    createRoomDiscussion: create,
    createRoomFeed: create,
    createRoomMembers: create,
    createRoomSky: create,
    createRoomWatch: create,
  };
});
jest.mock('expo-router', () => ({ useIsFocused: () => true, useFocusEffect: () => undefined }));

const thread = { threadId: 't', membershipId: 'm', membershipRevision: 1 };
const conversation = { conversationId: 'c', membershipId: 'm', membershipRevision: 1 };

const hooks: [name: string, everyMs: number, hook: (scope: AccountScope) => unknown][] = [
  ['a chat', 20_000, (scope) => useConversationThread(scope, conversation)],
  ['a thread', 20_000, (scope) => useContentThread(scope, thread)],
  ['a thread’s places', 20_000, (scope) => useThreadPlaces(scope, thread)],
  ['a thread’s calls', 20_000, (scope) => useThreadCalls(scope, thread, true)],
  ['a thread’s branches', 20_000, (scope) => useScenarioBoard(scope, thread, true)],
  ['a room', 20_000, (scope) => useRoom(scope, 'r')],
  ['a room’s discussion', 20_000, (scope) => useRoomDiscussion(scope, 'r', 'd')],
  ['a room’s feed', 20_000, (scope) => useRoomFeed(scope, 'r')],
  ['a room’s sky', 15_000, (scope) => useRoomSky(scope, 'r')],
  ['a room’s channels', 20_000, (scope) => useRoomChannels(scope, 'r', true)],
  ['a room’s people', 20_000, (scope) => useRoomMembers(scope, 'r', true)],
  ['a room’s stage', 20_000, (scope) => useRoomWatch(scope, 'r', true)],
];

/**
 * Time passes in short steps and what was asked in one step is answered after the next, so the question and the answer
 * are each drawn, if they draw anything: one long step would draw many changes as one.
 */
async function advance(ms: number) {
  for (let passed = 0; passed < ms; passed += 100) {
    const asked = mockUnanswered.splice(0);
    await act(() => jest.advanceTimersByTimeAsync(100));
    await act(() => {
      for (const answer of asked) answer();
      return Promise.resolve();
    });
  }
}

async function open(hook: (scope: AccountScope) => unknown) {
  const queryClient = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  const scope = {
    active: true,
    queryClient,
    queryKey: (...parts: string[]) => parts,
    storage: { get: () => undefined, set: () => undefined, remove: () => undefined },
  } as unknown as AccountScope;
  let renders = 0;
  const view = await renderHook(
    () => {
      renders++;
      return hook(scope);
    },
    {
      wrapper: ({ children }: { children: ReactNode }) => (
        <QueryClientProvider client={queryClient}>{children}</QueryClientProvider>
      ),
    },
  );
  // The first read.
  await advance(500);
  return {
    renders: () => renders,
    close: async () => {
      await view.unmount();
      queryClient.clear();
    },
  };
}

beforeEach(() => {
  jest.useFakeTimers();
  mockReads.mockClear();
  mockUnanswered.length = 0;
  mockHeld.state = { phase: 'loading', messages: [], cards: [], calls: [], places: [] };
  mockHeld.listeners.clear();
});
afterEach(() => jest.useRealTimers());

it.each(hooks)('%s: ten polls with nothing new draw nothing', async (_name, everyMs, hook) => {
  const hooked = await open(hook);
  const drawn = hooked.renders();
  mockReads.mockClear();
  await advance(everyMs - 1_000);
  expect(mockReads).not.toHaveBeenCalled();
  // The next wait starts when an answer arrives, so ten polls take ten intervals and ten answers.
  await advance(9 * everyMs + 3_200);
  expect(mockReads).toHaveBeenCalledTimes(10);
  expect(hooked.renders()).toBe(drawn);
  // What the controller says has changed still draws the screen, once.
  await act(() => mockPublish({ ...mockHeld.state }));
  expect(hooked.renders()).toBe(drawn + 1);
  await hooked.close();
});

it('a thread’s branches are read every 5 s while one is being prepared, and every 20 s again once it is there', async () => {
  const hooked = await open((scope) => useScenarioBoard(scope, thread, true));
  await act(() => mockPublish({ phase: 'ready', cards: [{ status: 'preparing' }] }));
  mockReads.mockClear();
  await advance(21_000);
  expect(mockReads).toHaveBeenCalledTimes(4);
  await act(() => mockPublish({ phase: 'ready', cards: [{ status: 'ready' }] }));
  mockReads.mockClear();
  await advance(61_000);
  expect(mockReads).toHaveBeenCalledTimes(3);
  await hooked.close();
});
