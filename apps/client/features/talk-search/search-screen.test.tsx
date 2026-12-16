import type * as React from 'react';
import { QueryClientProvider } from '@tanstack/react-query';
import { act, fireEvent, render, screen, waitFor } from '@testing-library/react-native';
import type { AccountScopeState } from '@knowscroll/client-core';
import { conversation, createdThread, id, peer, talkServer } from '@knowscroll/client-core/talk-fixture';
import { DisplayProvider } from '@knowscroll/ui';
import { ConversationsScreen } from '../conversations/conversations-screen';
import { FoundInChat, useFoundHere } from './found-message';
import { SearchScreen } from './search-screen';
import { useStartSearch } from './use-start-search';

const mockRouter = { navigate: jest.fn(), push: jest.fn(), replace: jest.fn(), back: jest.fn(), canGoBack: () => true };
jest.mock('expo-router', () => {
  const { useEffect } = jest.requireActual<typeof React>('react');
  return {
    useRouter: () => mockRouter,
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

async function mount(server: ReturnType<typeof talkServer>, node: React.ReactNode, width = 390) {
  mockAccount = { status: 'signed_in', scope: server.scope };
  await render(
    <QueryClientProvider client={server.scope.queryClient}>
      <DisplayProvider value={{ width, textScale: 1, reducedMotion: true }}>{node}</DisplayProvider>
    </QueryClientProvider>,
  );
}
async function finish(server: ReturnType<typeof talkServer>) {
  await screen.unmount();
  server.scope.end();
}
const asked = (server: ReturnType<typeof talkServer>) =>
  server.requests.filter(({ path }) => path === '/v1/social/search').map(({ body }) => body);
const field = () => screen.findByLabelText('Search names and messages');

beforeEach(() => Object.values(mockRouter).forEach((one) => 'mockClear' in one && one.mockClear()));

describe('searching Talk on a phone (labelled in-memory server)', () => {
  it('says what can be found, and that nothing typed is kept, before anything is typed', async () => {
    const server = talkServer();
    await mount(server, <SearchScreen />);
    expect(await screen.findByRole('header', { name: 'Search Talk' })).toBeOnTheScreen();
    expect(screen.getByText('What you type here isn’t kept. There is no search history.')).toBeOnTheScreen();
    await fireEvent.press(screen.getByRole('button', { name: 'Cancel' }));
    expect(mockRouter.back).toHaveBeenCalledTimes(1);
    await finish(server);
  });

  it('finds people and threads by name and messages by their words, and opens the chat there', async () => {
    const server = talkServer();
    server.bothInThread('Ravi and the tides');
    server.peerSays('high tide at six');
    server.peerSays('see you there');
    await mount(server, <SearchScreen />);
    await fireEvent.changeText(await field(), 'ravi');
    expect(await screen.findByTestId(`talk-row-${conversation.conversationId}`)).toBeOnTheScreen();
    expect(screen.getByTestId(`talk-thread-${createdThread.threadId}`)).toBeOnTheScreen();
    await fireEvent.changeText(await field(), 'tide');
    const hit = await screen.findByTestId(`found-${id(1001)}`);
    expect(hit).toHaveTextContent(/high tide at six/);
    expect(asked(server).at(-1)).toMatchObject({ words: 'tide' });
    await fireEvent.press(hit);
    // What was searched for is in no address.
    expect(mockRouter.push).toHaveBeenCalledWith(expect.stringMatching(/^\/conversations\/0199a000[^t]*$/));
    // A second press before the page is there opens no second page.
    await fireEvent.press(hit);
    expect(mockRouter.push).toHaveBeenCalledTimes(1);
    // The page of that chat opens at the message.
    let there: ReturnType<typeof useFoundHere>;
    const Chat = () => {
      there = useFoundHere();
      return null;
    };
    await screen.unmount();
    await mount(
      server,
      <FoundInChat chatId={conversation.conversationId}>
        <Chat />
      </FoundInChat>,
    );
    expect(there!.found).toMatchObject({ messageId: id(1001), sequence: 1, words: 'tide' });
    expect(there!.found?.around).toMatch(/^kch1_/);
    await finish(server);
  });

  it('asks nothing more once the search is left, also not for what was just typed', async () => {
    const server = talkServer();
    server.peerSays('high tide at six');
    await mount(server, <SearchScreen />);
    await fireEvent.changeText(await field(), 'tide');
    await screen.unmount();
    await act(() => new Promise((resolve) => setTimeout(resolve, 400)));
    expect(asked(server)).toEqual([]);
    server.scope.end();
  });

  it('says that there is nothing only once the names were looked through too', async () => {
    const server = talkServer();
    server.peerSays('hello');
    const letGo = server.holdNext('/v1/social/conversations/inbox');
    await mount(server, <SearchScreen />);
    await fireEvent.changeText(await field(), 'ravi');
    await waitFor(() => expect(asked(server)).toHaveLength(1));
    expect(await screen.findByText('No messages with “ravi”.')).toBeOnTheScreen();
    expect(screen.queryByText(/^Nothing for/)).toBeNull();
    await act(() => letGo());
    expect(await screen.findByTestId(`talk-row-${conversation.conversationId}`)).toBeOnTheScreen();
    await finish(server);
  });

  it('says when the chats could not be looked through, and asks again', async () => {
    const server = talkServer();
    server.peerSays('hello');
    // A refusal isn't tried again by itself, as a server's fault is.
    server.failNext('/v1/social/conversations/inbox', 'unavailable');
    await mount(server, <SearchScreen />);
    await fireEvent.changeText(await field(), 'ravi');
    expect(await screen.findByText('Couldn’t look through all your chats')).toBeOnTheScreen();
    expect(screen.queryByText(/^Nothing for/)).toBeNull();
    await fireEvent.press(screen.getByRole('button', { name: 'Try again' }));
    expect(await screen.findByTestId(`talk-row-${conversation.conversationId}`)).toBeOnTheScreen();
    await finish(server);
  });

  it('says that there is nothing, and what was not searched', async () => {
    const server = talkServer();
    server.peerSays('hello');
    await mount(server, <SearchScreen />);
    await fireEvent.changeText(await field(), 'zebra');
    expect(await screen.findByRole('header', { name: 'Nothing for “zebra”' })).toBeOnTheScreen();
    expect(screen.getByText('Messages in rooms aren’t searched yet.')).toBeOnTheScreen();
    await finish(server);
  });

  it('says when the messages did not come, and asks again', async () => {
    const server = talkServer();
    server.peerSays('high tide at six');
    server.failNext('/v1/social/search', 'server');
    await mount(server, <SearchScreen />);
    await fireEvent.changeText(await field(), 'tide');
    expect(await screen.findByText('Couldn’t search your messages')).toBeOnTheScreen();
    await fireEvent.press(screen.getByRole('button', { name: 'Try again' }));
    expect(await screen.findByTestId(`found-${id(1001)}`)).toBeOnTheScreen();
    await finish(server);
  });

  it('gives more than one page of messages on a press', async () => {
    const server = talkServer();
    for (let n = 1; n <= 33; n += 1) server.peerSays(`tide ${String(n)}`);
    await mount(server, <SearchScreen />);
    await fireEvent.changeText(await field(), 'tide');
    expect(await screen.findByText('30+')).toBeOnTheScreen();
    expect(screen.queryByTestId(`found-${id(1003)}`)).toBeNull();
    await fireEvent.press(screen.getByRole('button', { name: /more/i }));
    expect(await screen.findByTestId(`found-${id(1003)}`)).toBeOnTheScreen();
    expect(screen.getByText('33')).toBeOnTheScreen();
    await finish(server);
  });

  it('looks in one chat only, and names it', async () => {
    const server = talkServer();
    server.peerSays('high tide at six');
    await mount(server, <SearchScreen within={conversation.conversationId} />);
    const one = await screen.findByLabelText(`Search in ${peer.displayName}`);
    await fireEvent.changeText(one, 'tide');
    expect(await screen.findByTestId(`found-${id(1001)}`)).toBeOnTheScreen();
    expect(asked(server).at(-1)).toMatchObject({ within: conversation.conversationId });
    expect(screen.queryByText('Chats, threads and rooms')).toBeNull();
    await finish(server);
  });
});

describe('searching in Talk’s column on a desktop', () => {
  it('takes the place of the list, and gives it back', async () => {
    const server = talkServer();
    server.peerSays('high tide at six');
    await mount(server, <ConversationsScreen />, 1440);
    await screen.findByTestId(`talk-row-${conversation.conversationId}`);
    await fireEvent.press(screen.getByRole('button', { name: 'Search Talk' }));
    expect(mockRouter.push).not.toHaveBeenCalled();
    expect(screen.queryByTestId(`talk-row-${conversation.conversationId}`)).toBeNull();
    await fireEvent.changeText(await field(), 'tide');
    expect(await screen.findByTestId(`found-${id(1001)}`)).toBeOnTheScreen();
    await fireEvent.press(screen.getByRole('button', { name: 'Close search' }));
    expect(await screen.findByTestId(`talk-row-${conversation.conversationId}`)).toBeOnTheScreen();
    await finish(server);
  });

  it('is closed with Escape from its results too', async () => {
    const server = talkServer();
    server.peerSays('hello');
    await mount(server, <ConversationsScreen />, 1440);
    await fireEvent.press(await screen.findByRole('button', { name: 'Search Talk' }));
    await fireEvent(screen.getByTestId('search-results'), 'keyDown', { nativeEvent: { key: 'a' } });
    expect(await field()).toBeOnTheScreen();
    await fireEvent(screen.getByTestId('search-results'), 'keyDown', { nativeEvent: { key: 'Escape' } });
    expect(await screen.findByTestId(`talk-row-${conversation.conversationId}`)).toBeOnTheScreen();
    await finish(server);
  });

  it('begins again, with the cursor in the field, when one chat is searched after all of them', async () => {
    const server = talkServer();
    server.peerSays('high tide at six');
    let one = (): void => undefined;
    function AndOne() {
      const search = useStartSearch(server.scope, true);
      one = () => search(conversation.conversationId);
      return <ConversationsScreen />;
    }
    await mount(server, <AndOne />, 1440);
    await fireEvent.press(await screen.findByRole('button', { name: 'Search Talk' }));
    await fireEvent.changeText(await field(), 'tide');
    await act(() => one());
    const next = await screen.findByLabelText(`Search in ${peer.displayName}`);
    expect(next.props['value']).toBe('');
    expect(next.props['autoFocus']).toBe(true);
    await finish(server);
  });

  it('stays open, with its results, beside the chat that is opened from it', async () => {
    const server = talkServer();
    server.peerSays('high tide at six');
    await mount(server, <ConversationsScreen />, 1440);
    await fireEvent.press(await screen.findByRole('button', { name: 'Search Talk' }));
    await fireEvent.changeText(await field(), 'tide');
    await screen.findByTestId(`found-${id(1001)}`);
    await screen.unmount();
    await mount(server, <ConversationsScreen />, 1440);
    expect(await screen.findByTestId(`found-${id(1001)}`)).toBeOnTheScreen();
    expect((await field()).props['value']).toBe('tide');
    await finish(server);
  });

  it('has no page of its own there: what is typed goes to the column', async () => {
    const server = talkServer();
    await mount(server, <SearchScreen />, 1440);
    await waitFor(() => expect(mockRouter.replace).toHaveBeenCalledWith('/conversations'));
    await finish(server);
  });
});
