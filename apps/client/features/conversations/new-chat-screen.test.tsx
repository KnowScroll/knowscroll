import { QueryClientProvider } from '@tanstack/react-query';
import { act, fireEvent, render, screen, waitFor } from '@testing-library/react-native';
import { TALK_QUERY_KEY } from '@knowscroll/client-core';
import { conversation, id, peer, talkServer } from '@knowscroll/client-core/talk-fixture';
import { DisplayProvider } from '@knowscroll/ui';
import { conversationHref } from './conversation-links';
import { NewChat } from './new-chat-screen';

const START = '/v1/social/conversations/start';
const mockReplace = jest.fn();
const mockBack = jest.fn();
let mockCanGoBack = true;
jest.mock('expo-router', () => ({
  useRouter: () => ({ push: jest.fn(), replace: mockReplace, back: mockBack, canGoBack: () => mockCanGoBack }),
}));
jest.mock('../../platform/command-id', () => ({
  newCommandId: () => jest.requireActual<{ randomUUID: () => string }>('node:crypto').randomUUID(),
}));

async function open(server = talkServer(), to = peer.personId) {
  await render(
    <QueryClientProvider client={server.scope.queryClient}>
      <DisplayProvider value={{ width: 390, textScale: 1, reducedMotion: true }}>
        <NewChat scope={server.scope} to={to} />
      </DisplayProvider>
    </QueryClientProvider>,
  );
  const starts = () => server.requests.filter(({ path }) => path === START);
  return { server, starts };
}
const box = () => screen.findByLabelText(`Message ${peer.displayName}`);
const send = () => fireEvent.press(screen.getByRole('button', { name: 'Send message' }));
const friendsAgain = (server: ReturnType<typeof talkServer>) =>
  act(() => server.scope.queryClient.refetchQueries({ queryKey: server.scope.queryKey(TALK_QUERY_KEY, 'friends') }));
beforeEach(() => {
  mockReplace.mockClear();
  mockBack.mockClear();
  mockCanGoBack = true;
});

describe('a chat that is not there yet', () => {
  it('says that nothing is made yet, and makes it with the first message', async () => {
    const { server, starts } = await open();
    const field = await box();
    expect(
      screen.getByText(`Say hello to ${peer.displayName}. The chat starts with your first message.`),
    ).toBeOnTheScreen();
    await fireEvent.changeText(field, 'part 1 dekha?');
    expect(starts()).toHaveLength(0);
    await send();
    await send();
    // The cursor is in the box there as it was here, so the next message can be written at once.
    await waitFor(() => expect(mockReplace).toHaveBeenCalledWith(conversationHref(conversation, { writing: true })));
    expect(mockReplace).toHaveBeenCalledTimes(1);
    expect(starts()).toHaveLength(1);
    server.scope.end();
  });

  it('keeps the words without a connection, and tries the same command again', async () => {
    const { server, starts } = await open();
    await fireEvent.changeText(await box(), 'hello');
    server.failNext(START, 'network');
    await send();
    expect(
      await screen.findByText('No connection. Your words are still here, so you can send them again.'),
    ).toBeOnTheScreen();
    expect(await box()).toHaveProp('value', 'hello');
    await send();
    await waitFor(() => expect(mockReplace).toHaveBeenCalled());
    expect(new Set(starts().map(({ body }) => body['commandId'])).size).toBe(1);
    server.scope.end();
  });

  it('says they can’t be messaged when the server refuses, and not why', async () => {
    const { server } = await open();
    await fireEvent.changeText(await box(), 'hello');
    server.failNext(START, 'unavailable');
    await send();
    expect(await screen.findByText(`You can’t message ${peer.displayName} right now.`)).toBeOnTheScreen();
    expect(mockReplace).not.toHaveBeenCalled();
    server.scope.end();
  });

  it('opens the chat that is there already', async () => {
    const server = talkServer();
    server.peerSays('hi');
    await open(server);
    await waitFor(() => expect(mockReplace).toHaveBeenCalledWith(conversationHref(conversation)));
    server.scope.end();
  });

  it('keeps a message that is half written when the friend writes first, and says so', async () => {
    const { server, starts } = await open();
    await fireEvent.changeText(await box(), 'half a tho');
    server.peerSays('you there?');
    await friendsAgain(server);
    expect(
      await screen.findByText(`${peer.displayName} just wrote to you. You’ll see it when you send this.`),
    ).toBeOnTheScreen();
    expect(await box()).toHaveProp('value', 'half a tho');
    expect(mockReplace).not.toHaveBeenCalled();
    await send();
    await waitFor(() => expect(mockReplace).toHaveBeenCalledWith(conversationHref(conversation, { writing: true })));
    expect(starts()).toHaveLength(1);
    server.scope.end();
  });

  it('opens the chat when the friend writes first and nothing is written here yet', async () => {
    const { server } = await open();
    await box();
    server.peerSays('you there?');
    await friendsAgain(server);
    await waitFor(() => expect(mockReplace).toHaveBeenCalledWith(conversationHref(conversation)));
    server.scope.end();
  });

  it('says that it is sending, and stays away when the person has gone somewhere else meanwhile', async () => {
    const { server } = await open();
    await fireEvent.changeText(await box(), 'hello');
    const release = server.holdNext(START);
    await send();
    expect(await screen.findByText('Sending…')).toBeOnTheScreen();
    await screen.unmount();
    release();
    await waitFor(() => expect(server.storedTexts()).toEqual(['hello']));
    expect(mockReplace).not.toHaveBeenCalled();
    server.scope.end();
  });

  it('goes back to where the person came from, and to Talk when there is nothing behind it', async () => {
    const { server } = await open();
    await box();
    await fireEvent.press(screen.getByRole('button', { name: 'Back to Talk' }));
    expect(mockBack).toHaveBeenCalledTimes(1);
    expect(mockReplace).not.toHaveBeenCalled();
    mockCanGoBack = false;
    await fireEvent.press(screen.getByRole('button', { name: 'Back to Talk' }));
    expect(mockReplace).toHaveBeenCalledWith('/conversations');
    server.scope.end();
  });

  it('says it when the address names nobody they can message', async () => {
    const { server } = await open(talkServer(), id(999));
    expect(await screen.findByText('You can’t start this chat')).toBeOnTheScreen();
    server.scope.end();
  });
});
