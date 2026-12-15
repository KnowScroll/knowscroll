import { QueryClientProvider } from '@tanstack/react-query';
import { fireEvent, render, screen, waitFor } from '@testing-library/react-native';
import { conversation, id, peer, talkServer } from '@knowscroll/client-core/talk-fixture';
import { DisplayProvider } from '@knowscroll/ui';
import { conversationHref } from './conversation-links';
import { NewChat } from './new-chat-screen';

const START = '/v1/social/conversations/start';
const mockReplace = jest.fn();
jest.mock('expo-router', () => ({ useRouter: () => ({ push: jest.fn(), replace: mockReplace }) }));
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
beforeEach(() => mockReplace.mockClear());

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

  it('says it when the address names nobody they can message', async () => {
    const { server } = await open(talkServer(), id(999));
    expect(await screen.findByText('You can’t start this chat')).toBeOnTheScreen();
    server.scope.end();
  });
});
