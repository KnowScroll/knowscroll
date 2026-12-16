import type * as React from 'react';
import { QueryClientProvider } from '@tanstack/react-query';
import { act, fireEvent, render, screen, waitFor } from '@testing-library/react-native';
import type { AccountScopeState } from '@knowscroll/client-core';
import { conversation, invitedThread, peer, talkServer } from '@knowscroll/client-core/talk-fixture';
import { DisplayProvider, TalkThemeProvider } from '@knowscroll/ui';
import { ConversationsScreen } from './conversations-screen';

const mockPush = jest.fn();
jest.mock('expo-router', () => {
  const { useEffect } = jest.requireActual<typeof React>('react');
  return {
    useRouter: () => ({ navigate: jest.fn(), push: mockPush, replace: jest.fn(), canGoBack: () => false }),
    useFocusEffect: (effect: () => void | (() => void)) => useEffect(effect, [effect]),
  };
});
let mockAccount: AccountScopeState = { status: 'signed_out', reason: 'none' };
jest.mock('../../providers/account-scope', () => ({
  useAccountScopeIfPresent: () => ({ state: mockAccount, manager: { refresh: jest.fn() } }),
  useAccountInitial: () => undefined,
}));
jest.mock('expo-status-bar', () => ({ setStatusBarStyle: jest.fn() }));
jest.mock('../../platform/command-id', () => ({
  newCommandId: () => jest.requireActual<{ randomUUID: () => string }>('node:crypto').randomUUID(),
}));

async function mount(server: ReturnType<typeof talkServer>, theme?: 'sky' | 'daylight', width = 390) {
  mockAccount = { status: 'signed_in', scope: server.scope };
  await render(
    <QueryClientProvider client={server.scope.queryClient}>
      <DisplayProvider value={{ width, textScale: 1, reducedMotion: true }}>
        <TalkThemeProvider {...(theme === undefined ? {} : { name: theme })}>
          <ConversationsScreen />
        </TalkThemeProvider>
      </DisplayProvider>
    </QueryClientProvider>,
  );
}

/** Unmount first so the query cache's own timers are cancelled, then end the scope. */
async function finish(server: ReturnType<typeof talkServer>) {
  await screen.unmount();
  server.scope.end();
}

afterEach(() => {
  mockPush.mockClear();
});

describe('Talk inbox (labelled in-memory server)', () => {
  it('shows the first-visit screen when signed out, with actions that lead somewhere real', async () => {
    mockAccount = { status: 'signed_out', reason: 'none' };
    await render(
      <DisplayProvider value={{ width: 390, textScale: 1, reducedMotion: true }}>
        <ConversationsScreen />
      </DisplayProvider>,
    );
    expect(screen.getByText('No chats yet')).toBeOnTheScreen();
    expect(screen.queryByRole('button', { name: 'Start something' })).toBeNull();
    expect(screen.getByRole('link', { name: 'Share something' })).toBeOnTheScreen();
    expect(screen.getByRole('link', { name: 'Invite a friend' })).toBeOnTheScreen();
  });

  it('shows the empty screen for a signed-in person with no messages yet', async () => {
    const server = talkServer();
    await mount(server);
    expect(await screen.findByText('No chats yet')).toBeOnTheScreen();
    await fireEvent.press(screen.getByRole('button', { name: 'Message a friend' }));
    expect(await screen.findByRole('header', { name: 'Message a friend' })).toBeOnTheScreen();
    await finish(server);
  });

  it('draws the list on the dark sky under the Talk theme (cream names), and in ink in Daylight', async () => {
    for (const [theme, colour] of [
      ['sky', '#FFFDF2'],
      ['daylight', '#15302A'],
    ] as const) {
      const server = talkServer();
      server.peerSays('hello');
      await mount(server, theme);
      await screen.findByTestId(`talk-row-${conversation.conversationId}`);
      expect(screen.getByText(peer.displayName)).toHaveStyle({ color: colour });
      await finish(server);
    }
  });

  it('groups the list under a label for each kind, and draws a label only for a group that has rows', async () => {
    const server = talkServer();
    server.peerSays('hello');
    await mount(server);
    await screen.findByTestId(`talk-row-${conversation.conversationId}`);
    expect(screen.getByText('People')).toBeOnTheScreen();
    expect(screen.queryByText('Threads')).toBeNull();
    expect(screen.queryByText('Rooms')).toBeNull();
    await finish(server);
  });

  it('lists a conversation as one link with an unread description, and opens it with the person’s own reference', async () => {
    const server = talkServer();
    server.peerSays('Wait, so batching makes each answer slower?');
    await mount(server);
    const link = await screen.findByTestId(`talk-row-${conversation.conversationId}`);
    expect(link.props.accessibilityLabel).toContain(
      `${peer.displayName}, unread, Wait, so batching makes each answer slower?`,
    );
    expect(screen.getByText(peer.displayName)).toBeOnTheScreen();
    await fireEvent.press(link);
    expect(mockPush).toHaveBeenCalledWith(
      `/conversations/${conversation.conversationId}?m=${conversation.membershipId}&r=1`,
    );
    await finish(server);
  });

  it('shows an invitation as a card with a preview, and joins from the card into the thread', async () => {
    const server = talkServer();
    server.inviteToThread('Black holes');
    await mount(server);
    const card = await screen.findByTestId('thread-invitation');
    expect(card).toBeOnTheScreen();
    expect(screen.getByRole('header', { name: 'Black holes' })).toBeOnTheScreen();
    expect(screen.getByText('You can read everything already said in this thread.')).toBeOnTheScreen();
    // The invitation is a card, not a row in the list.
    expect(screen.queryByTestId(`talk-thread-${invitedThread.threadId}`)).toBeNull();
    const threadPath = `/threads/${invitedThread.threadId}?m=${invitedThread.membershipId}&r=1`;
    await fireEvent.press(screen.getByRole('link', { name: 'Preview the thread' }));
    expect(mockPush).toHaveBeenCalledWith(threadPath);
    mockPush.mockClear();
    await fireEvent.press(screen.getByRole('button', { name: 'Join the thread' }));
    await waitFor(() => expect(mockPush).toHaveBeenCalledWith(threadPath));
    expect(server.invitationAnswers()).toEqual(['join']);
    await finish(server);
  });

  it('puts an invitation away with one decline, and the card goes quietly', async () => {
    const server = talkServer();
    server.inviteToThread('Black holes');
    await mount(server);
    await fireEvent.press(await screen.findByRole('button', { name: 'Not now' }));
    await waitFor(() => expect(screen.queryByTestId('thread-invitation')).toBeNull());
    expect(server.invitationAnswers()).toEqual(['decline']);
    expect(mockPush).not.toHaveBeenCalled();
    await finish(server);
  });

  it('keeps the card and says so when the answer did not arrive, then retries the same command', async () => {
    const server = talkServer();
    server.inviteToThread('Black holes');
    await mount(server);
    server.failNext('/v1/social/threads/respond', 'network');
    await fireEvent.press(await screen.findByRole('button', { name: 'Not now' }));
    expect(await screen.findByText('Couldn’t reach KnowScroll.')).toBeOnTheScreen();
    await fireEvent.press(screen.getByRole('button', { name: 'Not now' }));
    await waitFor(() => expect(screen.queryByTestId('thread-invitation')).toBeNull());
    const answers = server.requests.filter((request) => request.path.endsWith('/threads/respond'));
    expect(answers).toHaveLength(2);
    expect(answers[0]?.body['commandId']).toBe(answers[1]?.body['commandId']);
    await finish(server);
  });

  it('has one + for everything that begins here, beside the account, with or without a chat', async () => {
    const empty = talkServer();
    await mount(empty);
    await screen.findByText('No chats yet');
    expect(screen.getByRole('button', { name: 'Start something' })).toBeOnTheScreen();
    // The account stays reachable from every tab header (D-006 c).
    expect(screen.getByRole('link', { name: 'Account and settings' })).toBeOnTheScreen();
    await finish(empty);
    const server = talkServer();
    server.peerSays('hello');
    await mount(server);
    await screen.findByText(peer.displayName);
    await fireEvent.press(screen.getByRole('button', { name: 'Start something' }));
    await fireEvent.press(screen.getByRole('button', { name: /^Invite a friend to KnowScroll/ }));
    expect(mockPush).toHaveBeenCalledWith('/friends');
    await finish(server);
  });

  it('is the first column of a desktop, with the rest of the window for the chat that is picked', async () => {
    const server = talkServer();
    server.peerSays('hello');
    await mount(server, undefined, 1440);
    await screen.findByText(peer.displayName);
    expect(screen.getByRole('header', { name: 'Talk' })).toBeOnTheScreen();
    expect(screen.getByRole('button', { name: 'Start something' })).toBeOnTheScreen();
    expect(screen.getByRole('header', { name: 'Pick a conversation' })).toBeOnTheScreen();
    expect(screen.getByText('It opens here, beside the list.')).toBeOnTheScreen();
    await finish(server);
  });

  it('asks nobody on a desktop to pick a conversation when there is none', async () => {
    const server = talkServer();
    await mount(server, undefined, 1440);
    expect(await screen.findByRole('button', { name: 'Message a friend' })).toBeOnTheScreen();
    expect(screen.queryByText('Pick a conversation')).toBeNull();
    expect(screen.getAllByText('No chats yet')).toHaveLength(1);
    await finish(server);
  });

  it('says that Talk didn’t load when only the threads are missing, and not that there are none', async () => {
    const server = talkServer();
    server.failNext('/v1/social/threads/inbox', 'unavailable');
    await mount(server);
    expect(await screen.findByText('Talk didn’t load')).toBeOnTheScreen();
    await fireEvent.press(screen.getByRole('button', { name: 'Try again' }));
    expect(await screen.findByText('No chats yet')).toBeOnTheScreen();
    await finish(server);
  });

  it('says it is offline, and keeps what it has, when a later read fails', async () => {
    const server = talkServer();
    server.peerSays('hello');
    await mount(server);
    await screen.findByText(peer.displayName);
    server.failNext('/v1/social/conversations/inbox', 'unavailable');
    await act(async () => {
      await server.scope.queryClient.refetchQueries();
    });
    await waitFor(() => expect(screen.getByText(/may be out of date/)).toBeOnTheScreen());
    expect(screen.getByText(peer.displayName)).toBeOnTheScreen();
    await finish(server);
  });

  it('says so when only the rooms are missing, with a way to read them again', async () => {
    const server = talkServer();
    server.peerSays('hello');
    server.failNext('/v1/rooms/list', 'unavailable');
    await mount(server);
    await screen.findByText(peer.displayName);
    expect(await screen.findByText(/may be out of date/)).toBeOnTheScreen();
    await fireEvent.press(screen.getByRole('button', { name: 'Try again' }));
    await waitFor(() => expect(screen.queryByText(/may be out of date/)).toBeNull());
    await finish(server);
  });

  it('offers a retry when the first read fails', async () => {
    const server = talkServer();
    server.failNext('/v1/social/conversations/inbox', 'unavailable');
    await mount(server);
    expect(await screen.findByText('Talk didn’t load')).toBeOnTheScreen();
    expect(screen.getByText('Check your connection, then try again. Your chats are safe.')).toBeOnTheScreen();
    await fireEvent.press(screen.getByRole('button', { name: 'Try again' }));
    expect(await screen.findByText('No chats yet')).toBeOnTheScreen();
    await finish(server);
  });
});
