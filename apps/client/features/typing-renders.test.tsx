import { createElement, type ComponentProps, type ReactNode } from 'react';
import type * as React from 'react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { act, fireEvent, render, screen, waitFor } from '@testing-library/react-native';
import type { AccountScope, ContentThreadController, ContentThreadState } from '@knowscroll/client-core';
import { conversation, id, peer, talkServer } from '@knowscroll/client-core/talk-fixture';
import { DisplayProvider } from '@knowscroll/ui';
import { DevicePreferencesProvider } from '../providers/device-preferences';
import { defaultDevicePreferences } from './account/device-preferences';
import { ConversationScreen } from './conversations/conversation-screen';
import type * as TalkMessageModule from './conversations/talk-message';
import { placeViews } from './conversations/talk-test-places';
import { OpenDiscussion } from './rooms/discussion-screen';
import type * as RoomMessageModule from './rooms/room-message';
import { ThreadView } from './threads/thread-view';

/**
 * Typing draws the message box again and no message above it, in a chat, a thread and a room. Counted as renders of a
 * message row, over a list of 50. What the box keeps and says while it is typed in is checked beside it.
 */
let mockRows = 0;
jest.mock('./conversations/talk-message', () => {
  const actual = jest.requireActual<typeof TalkMessageModule>('./conversations/talk-message');
  const { createElement: draw } = jest.requireActual<typeof React>('react');
  return {
    ...actual,
    TalkMessage: (props: ComponentProps<typeof actual.TalkMessage>) => {
      mockRows++;
      return draw(actual.TalkMessage, props);
    },
  };
});
jest.mock('./rooms/room-message', () => {
  const actual = jest.requireActual<typeof RoomMessageModule>('./rooms/room-message');
  const { createElement: draw } = jest.requireActual<typeof React>('react');
  return {
    ...actual,
    RoomChatMessage: (props: ComponentProps<typeof actual.RoomChatMessage>) => {
      mockRows++;
      return draw(actual.RoomChatMessage, props);
    },
  };
});
jest.mock('expo-router', () => {
  const { useEffect } = jest.requireActual<typeof React>('react');
  return {
    useRouter: () => ({
      navigate: jest.fn(),
      push: jest.fn(),
      replace: jest.fn(),
      back: jest.fn(),
      canGoBack: () => false,
    }),
    useFocusEffect: (effect: () => void | (() => void)) => useEffect(effect, [effect]),
    useIsFocused: () => true,
  };
});
let mockScope: AccountScope;
const mockSignedIn = () => ({ state: { status: 'signed_in', scope: mockScope }, manager: { refresh: jest.fn() } });
jest.mock('../providers/account-scope', () => ({
  useAccountScope: () => mockSignedIn(),
  useAccountScopeIfPresent: () => mockSignedIn(),
  useAccountInitial: () => 'A',
}));
jest.mock('../platform/command-id', () => ({
  newCommandId: () => jest.requireActual<{ randomUUID: () => string }>('node:crypto').randomUUID(),
}));

const WORDS = 'twenty letters typed';
const MESSAGES = 50;

const around = (client: QueryClient, node: ReactNode) =>
  createElement(
    QueryClientProvider,
    { client },
    <DevicePreferencesProvider initial={defaultDevicePreferences}>
      <DisplayProvider value={{ width: 390, textScale: 1, reducedMotion: true }}>{node}</DisplayProvider>
    </DevicePreferencesProvider>,
  );

/** Types the words one letter more each time, and tells how many message rows that drew. */
async function typeInto(label: string) {
  const before = mockRows;
  for (let letters = 1; letters <= WORDS.length; letters++)
    await fireEvent.changeText(screen.getByLabelText(label), WORDS.slice(0, letters));
  expect(screen.getByLabelText(label).props.value).toBe(WORDS);
  return mockRows - before;
}

beforeEach(() => {
  mockRows = 0;
  placeViews();
});

it('a chat: no message is drawn while its words are typed, and the words are kept, told of and cleared as before', async () => {
  const server = talkServer();
  for (let n = 1; n <= MESSAGES; n++) server.peerSays(`message ${String(n)}`);
  mockScope = server.scope;
  const told = jest.spyOn(server.scope, 'noteWriting');
  const key = `talk.draft.${conversation.conversationId}`;
  const chat = () =>
    around(
      server.scope.queryClient,
      <ConversationScreen conversationId={conversation.conversationId} m={conversation.membershipId} r="1" />,
    );
  const first = await render(chat());
  await fireEvent.press(await screen.findByRole('button', { name: 'Earlier messages' }));
  await screen.findByText('message 1');
  const box = `Message ${peer.displayName}`;

  expect(await typeInto(box)).toBe(0);
  expect(told).toHaveBeenCalledTimes(WORDS.length);
  expect(server.scope.storage.get(key)).toBe(WORDS);

  // Leaving and coming back.
  await first.unmount();
  await render(chat());
  expect((await screen.findByLabelText(box)).props.value).toBe(WORDS);

  await fireEvent.press(screen.getByRole('button', { name: 'Send message' }));
  expect(screen.getByLabelText(box).props.value).toBe('');
  expect(server.scope.storage.get(key)).toBeUndefined();
  await waitFor(() => expect(server.storedTexts()).toContain(WORDS));
  await screen.unmount();
  server.scope.end();
});

it('a thread: no message is drawn while its words are typed, and the words are kept and sent as before', async () => {
  const server = talkServer();
  mockScope = server.scope;
  const person = { kind: 'person' as const, personId: id(91), handle: 'fixture.lena', displayName: 'Lena' };
  const send = jest.fn(() => Promise.resolve());
  const state = {
    phase: 'ready',
    messages: Array.from({ length: MESSAGES }, (_, n) => ({
      messageId: id(2000 + n),
      sequence: n + 1,
      status: 'available',
      author: person,
      recordedAt: '2026-10-24T10:00:00.000Z',
      body: { kind: 'text', text: `message ${String(n + 1)}` },
    })),
    invites: [],
    outgoing: [],
    episodes: [],
    participants: [],
    sequence: 'single',
    hasOlder: false,
    loadingOlder: false,
    wishes: [],
  } as unknown as ContentThreadState;
  const controller = { send, openAt: jest.fn(), load: jest.fn() } as unknown as ContentThreadController;
  const threadId = id(60);
  const view = () =>
    around(
      server.scope.queryClient,
      <ThreadView
        scope={server.scope}
        thread={{ threadId, membershipId: id(61), membershipRevision: 1 }}
        controller={controller}
        state={state}
        title="A thread"
        back={undefined}
        onLeft={jest.fn()}
      />,
    );
  const first = await render(view());
  await screen.findByText(`message ${String(MESSAGES)}`);

  expect(await typeInto('Message the thread')).toBe(0);
  expect(server.scope.storage.get(`thread.draft.${threadId}`)).toBe(WORDS);
  await first.unmount();
  await render(view());
  expect((await screen.findByLabelText('Message the thread')).props.value).toBe(WORDS);

  await fireEvent.press(screen.getByRole('button', { name: 'Send message' }));
  expect(send).toHaveBeenCalledWith({ kind: 'text', text: WORDS }, undefined);
  expect(screen.getByLabelText('Message the thread').props.value).toBe('');
  expect(server.scope.storage.get(`thread.draft.${threadId}`)).toBeUndefined();
  await screen.unmount();
  server.scope.end();
});

it('a room: no message is drawn while its words are typed, and each discussion keeps its own words until sent', async () => {
  const asha = { kind: 'person' as const, personId: id(10), handle: 'ci.asha', displayName: 'Asha fixture' };
  const ravi = { kind: 'person' as const, personId: id(11), handle: 'ci.ravi', displayName: 'Ravi fixture' };
  const queryClient = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  const kept = new Map<string, string>();
  const noteTyping = jest.fn();
  // No answer comes: what is checked is the box, which does not wait for one.
  const send = jest.fn(() => new Promise<never>(() => {}));
  const scope = {
    active: true,
    id: 'scope-1',
    queryClient,
    queryKey: (...parts: (string | number)[]) => ['scope', 'scope-1', ...parts],
    storage: {
      get: (key: string) => kept.get(key),
      set: (key: string, value: string) => void kept.set(key, value),
      remove: (key: string) => void kept.delete(key),
    },
    noteTyping,
    api: {
      rooms: {
        send,
        readDiscussion: ({ discussionId }: { discussionId: string }) =>
          Promise.resolve({
            status: 'ready',
            room: { roomId: id(1), name: 'Space room', kind: 'engine', status: 'open' },
            you: asha,
            discussion: { discussionId, kind: 'topic', title: 'Topic', pinned: false },
            canPost: true,
            inhabitants: [],
            latestMessageSequence: MESSAGES,
            messages: Array.from({ length: MESSAGES }, (_, n) => ({
              messageId: id(3000 + n),
              sequence: n + 1,
              status: 'available',
              author: ravi,
              recordedAt: '2026-10-24T08:00:00.000Z',
              body: { kind: 'text', text: `message ${String(n + 1)}` },
            })),
            limit: MESSAGES,
            history: { kind: 'end' },
            catchUpCursor: `krc1_${'A'.repeat(26)}`,
          }),
        changes: () =>
          Promise.resolve({
            status: 'ready',
            changes: [],
            continuation: { kind: 'caught_up', cursor: `krc1_${'A'.repeat(26)}` },
          }),
      },
    },
  } as unknown as AccountScope;
  const room = (discussionId: string) =>
    around(queryClient, <OpenDiscussion scope={scope} roomId={id(1)} discussionId={discussionId} />);
  const box = 'Message this discussion';

  const first = await render(room(id(2)));
  await screen.findByText(`message ${String(MESSAGES)}`);
  expect(await typeInto(box)).toBe(0);
  expect(noteTyping).toHaveBeenCalledTimes(WORDS.length);
  expect(noteTyping).toHaveBeenLastCalledWith(id(1), id(2));
  await first.unmount();

  // Another discussion has its own box; the first one's words wait for it.
  const other = await render(room(id(3)));
  expect((await screen.findByLabelText(box)).props.value).toBe('');
  await other.unmount();
  await render(room(id(2)));
  expect((await screen.findByLabelText(box)).props.value).toBe(WORDS);

  await fireEvent.press(screen.getByRole('button', { name: 'Send message' }));
  expect(send).toHaveBeenCalledTimes(1);
  expect(screen.getByLabelText(box).props.value).toBe('');
  await screen.unmount();
  await render(room(id(2)));
  expect((await screen.findByLabelText(box)).props.value).toBe('');
  await screen.unmount();
  queryClient.clear();
});

it('a chat left open over midnight turns Today into Yesterday when a poll comes back with nothing new', async () => {
  // The chat is opened ten seconds before the midnight that ends the day of its message.
  const late = new Date('2026-10-24T08:00:00.000Z');
  late.setHours(23, 59, 50, 0);
  jest.useFakeTimers({ now: late });
  const server = talkServer();
  server.peerSays('see you tomorrow');
  mockScope = server.scope;
  await render(
    around(
      server.scope.queryClient,
      <ConversationScreen conversationId={conversation.conversationId} m={conversation.membershipId} r="1" />,
    ),
  );
  await act(() => jest.advanceTimersByTimeAsync(1_000));
  expect(screen.getByText('Today')).toBeTruthy();

  // Past midnight and past the next poll. No day label has a clock of its own: the controller's publish moves it.
  for (let second = 0; second < 40; second++) await act(() => jest.advanceTimersByTimeAsync(1_000));
  expect(screen.getByText('Yesterday')).toBeTruthy();
  expect(screen.queryByText('Today')).toBeNull();
  await screen.unmount();
  server.scope.end();
  jest.useRealTimers();
});
