import type * as React from 'react';
import { QueryClientProvider } from '@tanstack/react-query';
import { act, fireEvent, render, screen, waitFor, within } from '@testing-library/react-native';
import { AppState, TextInput } from 'react-native';
import { setStatusBarStyle } from 'expo-status-bar';
import type { AccountScopeState } from '@knowscroll/client-core';
import { conversation, createdThread, id, peer, talkServer } from '@knowscroll/client-core/talk-fixture';
import { capsuleLabel } from '@knowscroll/client-core';
import { DisplayProvider } from '@knowscroll/ui';
import { DevicePreferencesProvider } from '../../providers/device-preferences';
import { defaultDevicePreferences } from '../account/device-preferences';
import { opensAtFound } from '../talk-search/found-message';
import { ConversationScreen } from './conversation-screen';
import { openMenu, placeViews } from './talk-test-places';

const mockCopy = jest.fn();
jest.mock('expo-clipboard', () => ({
  setStringAsync: (text: string) => {
    mockCopy(text);
    return Promise.resolve();
  },
}));

jest.mock('expo-status-bar', () => ({ setStatusBarStyle: jest.fn() }));
const mockPush = jest.fn();
const mockReplace = jest.fn();
jest.mock('expo-router', () => {
  const { useEffect } = jest.requireActual<typeof React>('react');
  return {
    useRouter: () => ({
      navigate: jest.fn(),
      push: mockPush,
      replace: mockReplace,
      back: jest.fn(),
      canGoBack: () => false,
    }),
    useFocusEffect: (effect: () => void | (() => void)) => useEffect(effect, [effect]),
  };
});
let mockAccount: AccountScopeState = { status: 'signed_out', reason: 'none' };
jest.mock('../../providers/account-scope', () => ({
  useAccountScope: () => ({ state: mockAccount, manager: { refresh: jest.fn() } }),
  useAccountInitial: () => 'A',
}));
jest.mock('../../platform/command-id', () => ({
  newCommandId: () => jest.requireActual<{ randomUUID: () => string }>('node:crypto').randomUUID(),
}));

async function open(server: ReturnType<typeof talkServer>, width = 390, chatListHidden = false) {
  mockAccount = { status: 'signed_in', scope: server.scope };
  await render(
    <QueryClientProvider client={server.scope.queryClient}>
      <DevicePreferencesProvider initial={{ ...defaultDevicePreferences, chatListHidden }}>
        <DisplayProvider value={{ width, textScale: 1, reducedMotion: true }}>
          <ConversationScreen conversationId={conversation.conversationId} m={conversation.membershipId} r="1" />
        </DisplayProvider>
      </DevicePreferencesProvider>
    </QueryClientProvider>,
  );
}

/** Opens the card behind the friend's name. */
const openCard = async (name: string = peer.displayName) => {
  await fireEvent.press(await screen.findByRole('button', { name: `Open ${name}’s card` }));
  return screen.findByTestId('name-card');
};

/** Unmount first so the query cache's own timers are cancelled, then end the scope. */
async function finish(server: ReturnType<typeof talkServer>) {
  await screen.unmount();
  server.scope.end();
}

beforeEach(placeViews);
afterEach(() => {
  mockPush.mockClear();
  mockReplace.mockClear();
});

describe('conversation thread screen (labelled in-memory server)', () => {
  it('shows the peer’s name, a first-time hint and a composer for an empty thread', async () => {
    const server = talkServer();
    await open(server);
    expect(await screen.findByText('No messages yet. Say hello.')).toBeOnTheScreen();
    expect(screen.getByRole('header', { name: peer.displayName })).toBeOnTheScreen();
    expect(screen.getByLabelText(`Message ${peer.displayName}`)).toBeOnTheScreen();
    await finish(server);
  });

  it('sets the phone’s clock for Talk’s dark ground, whatever the screen before it left', async () => {
    const server = talkServer();
    setStatusBarStyle('dark');
    await open(server);
    expect(setStatusBarStyle).toHaveBeenLastCalledWith('light');
    await finish(server);
  });

  it('sends a message once, clears the box and shows the bubble in order', async () => {
    const server = talkServer();
    server.peerSays('Wait, so batching makes each answer slower?');
    await open(server);
    await screen.findByText('Wait, so batching makes each answer slower?');
    const input = screen.getByLabelText(`Message ${peer.displayName}`);
    await fireEvent.changeText(input, 'A little — that’s the trade.');
    await fireEvent.press(screen.getByRole('button', { name: 'Send message' }));
    expect(await screen.findByText('A little — that’s the trade.')).toBeOnTheScreen();
    await waitFor(() =>
      expect(server.storedTexts()).toEqual([
        'Wait, so batching makes each answer slower?',
        'A little — that’s the trade.',
      ]),
    );
    expect(screen.getByLabelText(`Message ${peer.displayName}`).props.value).toBe('');
    await finish(server);
  });

  it('puts a chat’s first message in the list beside it at once, without a live hint', async () => {
    const server = talkServer();
    await open(server, 1440);
    const input = await screen.findByLabelText(`Message ${peer.displayName}`);
    expect(await screen.findByText('No chats yet')).toBeOnTheScreen();
    await fireEvent.changeText(input, 'what did you read today?');
    await fireEvent.press(screen.getByRole('button', { name: 'Send message' }));
    expect(await screen.findByTestId(`talk-row-${conversation.conversationId}`)).toBeOnTheScreen();
    await finish(server);
  });

  it('keeps a message that got no answer waiting, and sends it again once by itself', async () => {
    const server = talkServer();
    await open(server);
    await screen.findByText('No messages yet. Say hello.');
    server.failNext('/v1/social/conversations/send', 'lost_response');
    await fireEvent.changeText(screen.getByLabelText(`Message ${peer.displayName}`), 'did it arrive?');
    await fireEvent.press(screen.getByRole('button', { name: 'Send message' }));
    expect(await screen.findByText('Waiting to send')).toBeOnTheScreen();
    expect(screen.getByText('No connection. We’ll send when you’re back.')).toBeOnTheScreen();
    expect(screen.queryByRole('button', { name: 'Try again' })).toBeNull();
    // The next read works: the connection is back, and nobody has to press anything.
    await server.scope.queryClient.refetchQueries();
    await waitFor(() => expect(screen.queryByText('Waiting to send')).toBeNull());
    await waitFor(() => expect(screen.queryByText(/^No connection/)).toBeNull());
    expect(screen.getAllByText('did it arrive?')).toHaveLength(1);
    expect(server.storedTexts()).toEqual(['did it arrive?']);
    await finish(server);
  });

  it('says it did not send when that one try fails too, and offers Try again and Remove', async () => {
    const server = talkServer();
    await open(server);
    await screen.findByText('No messages yet. Say hello.');
    for (const _ of [1, 2]) server.failNext('/v1/social/conversations/send', 'network');
    await fireEvent.changeText(screen.getByLabelText(`Message ${peer.displayName}`), 'the sun does a third');
    await fireEvent.press(screen.getByRole('button', { name: 'Send message' }));
    await screen.findByText('Waiting to send');
    await server.scope.queryClient.refetchQueries();
    expect(await screen.findByText('Didn’t send.')).toBeOnTheScreen();
    expect(screen.getByRole('button', { name: 'Remove' })).toBeOnTheScreen();
    await fireEvent.press(screen.getByRole('button', { name: 'Try again' }));
    await waitFor(() => expect(screen.queryByText('Didn’t send.')).toBeNull());
    await waitFor(() => expect(server.storedTexts()).toEqual(['the sun does a third']));
    await finish(server);
  });

  it('shows a shared card with its title and opens the content on its own page', async () => {
    const server = talkServer();
    await open(server);
    await screen.findByText('No messages yet. Say hello.');
    const content = { assetId: id(77), assetRevision: 1 };
    await server.scope.api.conversations.send({
      version: 'direct-conversation.v1',
      commandId: id(900),
      conversation,
      body: { kind: 'content', target: content, note: 'This is the bit I meant' },
    });
    await server.scope.queryClient.refetchQueries();
    expect(await screen.findByText('What one answer costs to serve')).toBeOnTheScreen();
    expect(screen.getByText('This is the bit I meant')).toBeOnTheScreen();
    await fireEvent.press(screen.getByRole('link', { name: 'Open Reel' }));
    expect(mockPush).toHaveBeenCalledWith(`/reel/${content.assetId}`);
    await finish(server);
  });

  it('puts messages that arrived while the connection was lost under one divider, and none without a loss', async () => {
    const server = talkServer();
    server.peerSays('before the loss');
    await open(server);
    await screen.findByText('before the loss');
    server.peerSays('arrived live');
    await server.scope.queryClient.refetchQueries();
    await screen.findByText('arrived live');
    expect(screen.queryByTestId('away-divider')).toBeNull();
    server.failNext('/v1/social/conversations/changes', 'network');
    await server.scope.queryClient.refetchQueries();
    expect(await screen.findByText('No connection. We’ll send when you’re back.')).toBeOnTheScreen();
    server.peerSays('while you were gone');
    await server.scope.queryClient.refetchQueries();
    await screen.findByText('while you were gone');
    expect(screen.getByText('WHILE YOU WERE AWAY')).toBeOnTheScreen();
    expect(screen.getAllByTestId('away-divider')).toHaveLength(1);
    await finish(server);
  });

  it('draws the "New since you were here" line over what the peer wrote after the person’s own read position', async () => {
    const server = talkServer();
    server.peerSays('read already');
    await server.scope.api.conversations.markRead({
      version: 'direct-conversation.v1',
      commandId: id(902),
      conversation,
      throughSequence: 1,
    });
    server.peerSays('written after');
    await open(server);
    await screen.findByText('written after');
    expect(screen.getByText('NEW SINCE YOU WERE HERE')).toBeOnTheScreen();
    expect(screen.getAllByTestId('new-since-divider')).toHaveLength(1);
    expect(screen.queryByTestId('away-divider')).toBeNull();
    await finish(server);
  });

  it('draws no "New since you were here" line for a conversation read to the end', async () => {
    const server = talkServer();
    server.peerSays('read already');
    await server.scope.api.conversations.markRead({
      version: 'direct-conversation.v1',
      commandId: id(903),
      conversation,
      throughSequence: 1,
    });
    await open(server);
    await screen.findByText('read already');
    expect(screen.queryByTestId('new-since-divider')).toBeNull();
    await finish(server);
  });

  it('turns the shared card into a thread with the other person, once, from their card', async () => {
    const server = talkServer();
    await open(server);
    await screen.findByText('No messages yet. Say hello.');
    const content = { assetId: id(77), assetRevision: 1 };
    await server.scope.api.conversations.send({
      version: 'direct-conversation.v1',
      commandId: id(901),
      conversation,
      body: { kind: 'content', target: content },
    });
    await server.scope.queryClient.refetchQueries();
    await screen.findByText('What one answer costs to serve');
    await openCard();
    await fireEvent.press(screen.getByRole('button', { name: 'Start thread' }));
    expect(await screen.findByText(/joins when they answer/)).toBeOnTheScreen();
    await fireEvent.changeText(screen.getByLabelText('Thread name (optional)'), 'Batching');
    await fireEvent.press(screen.getByRole('button', { name: 'Start thread' }));
    await fireEvent.press(await screen.findByRole('button', { name: 'Open thread' }));
    expect(mockPush).toHaveBeenCalledWith(
      `/threads/${createdThread.threadId}?m=${createdThread.membershipId}&r=${String(createdThread.membershipRevision)}`,
    );
    const created = server.requests.filter((request) => request.path.endsWith('/threads/create'));
    expect(created).toHaveLength(1);
    expect(created[0]?.body).toMatchObject({ root: content, friendPersonIds: [peer.personId], name: 'Batching' });
    await finish(server);
  });

  it('asks to share something first while the conversation has no shared card, and then does', async () => {
    const server = talkServer();
    server.peerSays('hello');
    server.keeps([{ assetId: id(78), kind: 'scroll', title: 'Twice a month' }]);
    await open(server);
    await screen.findByText('hello');
    await openCard();
    await fireEvent.press(screen.getByRole('button', { name: 'Start thread' }));
    expect(await screen.findByText(/^Share a Reel or Scroll first/)).toBeOnTheScreen();
    await fireEvent.press(screen.getByRole('button', { name: 'Share a Reel or Scroll' }));
    // One sheet at a time: the second opens when the first has gone.
    await fireEvent.press(await screen.findByRole('button', { name: 'Twice a month, Scroll' }));
    expect(screen.queryByText(/^Share a Reel or Scroll first/)).toBeNull();
    await finish(server);
  });

  it('shares a kept Scroll from the +, shows it at once, and keeps it when there is no answer', async () => {
    const server = talkServer();
    server.peerSays('what did you read?');
    server.keeps([{ assetId: id(78), kind: 'scroll', title: 'Twice a month' }]);
    await open(server);
    await screen.findByText('what did you read?');
    await fireEvent.press(screen.getByRole('button', { name: 'Share or start' }));
    await fireEvent.press(await screen.findByRole('menuitem', { name: 'Share a Reel or Scroll' }));
    await fireEvent.press(await screen.findByRole('button', { name: 'Twice a month, Scroll' }));
    await fireEvent.changeText(screen.getByLabelText('Add a note (optional)'), 'this one explains it');
    server.failNext('/v1/social/conversations/send', 'lost_response');
    await fireEvent.press(screen.getByRole('button', { name: `Share with ${peer.displayName}` }));
    const waiting = await screen.findByTestId('outgoing-card');
    expect(within(waiting).getByText('Twice a month')).toBeOnTheScreen();
    expect(within(waiting).getByText('this one explains it')).toBeOnTheScreen();
    expect(await screen.findByText('Waiting to send')).toBeOnTheScreen();
    const sent = server.requests.filter((request) => request.path.endsWith('/conversations/send'));
    expect(sent[0]?.body['body']).toEqual({
      kind: 'content',
      target: { assetId: id(78), assetRevision: 1 },
      note: 'this one explains it',
    });
    await finish(server);
  });

  it('closes what is being shared when the friend leaves meanwhile', async () => {
    const server = talkServer();
    server.peerSays('hello');
    server.keeps([{ assetId: id(78), kind: 'scroll', title: 'Twice a month' }]);
    await open(server);
    await screen.findByText('hello');
    await fireEvent.press(screen.getByRole('button', { name: 'Share or start' }));
    await fireEvent.press(await screen.findByRole('menuitem', { name: 'Share a Reel or Scroll' }));
    await screen.findByRole('button', { name: 'Twice a month, Scroll' });
    server.peerLeaves();
    await act(() => server.scope.queryClient.refetchQueries());
    await waitFor(() => expect(screen.queryByRole('button', { name: 'Twice a month, Scroll' })).toBeNull());
    await finish(server);
  });

  it('says the other person left, keeps the history and removes the composer', async () => {
    const server = talkServer();
    server.peerSays('goodbye');
    await open(server);
    await screen.findByText('goodbye');
    server.peerLeaves();
    await server.scope.queryClient.refetchQueries();
    expect(
      await screen.findByText(
        `${peer.displayName} left this chat. You can still read it, but you can’t send anything more.`,
      ),
    ).toBeOnTheScreen();
    expect(screen.getByText('goodbye')).toBeOnTheScreen();
    expect(screen.queryByLabelText(`Message ${peer.displayName}`)).toBeNull();
    await finish(server);
  });

  it('names a deleted account neutrally, keeps the history and offers nothing to block', async () => {
    const server = talkServer();
    server.peerSays('goodbye');
    await open(server);
    await screen.findByText('goodbye');
    server.peerDeletes();
    await server.scope.queryClient.refetchQueries();
    expect(
      await screen.findByText('This account was deleted. You can read it, but you can’t send anything more.'),
    ).toBeOnTheScreen();
    expect(screen.getByText('goodbye')).toBeOnTheScreen();
    expect(screen.getByRole('header', { name: 'Deleted account' })).toBeOnTheScreen();
    await openCard('Deleted account');
    expect(screen.queryByRole('button', { name: /^Block/ })).toBeNull();
    await finish(server);
  });

  it('draws a capsule for the day and the time under the last message of a run', async () => {
    const server = talkServer();
    server.peerSays('part 1 dekha?');
    server.peerSays('moon ka bulge samajh aaya');
    await open(server);
    await screen.findByText('moon ka bulge samajh aaya');
    // The fixture's messages are all from one moment: one run, so one time under the second.
    const capsule = capsuleLabel(new Date('2026-10-24T08:00:00.000Z'), new Date());
    expect(screen.getByRole('header', { name: capsule })).toBeOnTheScreen();
    expect(screen.getAllByTestId('message-time')).toHaveLength(1);
    await finish(server);
  });

  describe('SEEN under the person’s latest message', () => {
    const sendOwn = (text: string, commandId: number) =>
      openedServer.scope.api.conversations.send({
        version: 'direct-conversation.v1',
        commandId: id(commandId),
        conversation,
        body: { kind: 'text', text },
      });
    let openedServer: ReturnType<typeof talkServer>;

    it('says Sent under the latest own message, Seen once the server says the other person read to it, and never under older ones', async () => {
      openedServer = talkServer();
      openedServer.peerSays('part 1 dekha?');
      await open(openedServer);
      await screen.findByText('part 1 dekha?');
      await sendOwn('haan, dekha', 901);
      await openedServer.scope.queryClient.refetchQueries();
      await screen.findByText('haan, dekha');
      expect(await screen.findByText(/· Sent$/)).toBeOnTheScreen();
      expect(screen.queryByText(/· Seen$/)).toBeNull();

      // The other person reads to it (both share): the next read carries it, and no second message is needed.
      openedServer.peerReadsThrough(2);
      await openedServer.scope.queryClient.refetchQueries();
      expect(await screen.findByText(/· Seen$/)).toBeOnTheScreen();
      expect(screen.queryByText(/· Sent$/)).toBeNull();

      // A newer own message is the one that carries the word, and it is not seen yet.
      await sendOwn('tu bata', 902);
      await openedServer.scope.queryClient.refetchQueries();
      await screen.findByText('tu bata');
      expect(await screen.findByText(/· Sent$/)).toBeOnTheScreen();
      expect(screen.queryByText(/· Seen$/)).toBeNull();
      await finish(openedServer);
    });

    it('goes back to Sent when either person hides theirs, because the server then says nothing', async () => {
      openedServer = talkServer();
      openedServer.peerSays('part 1 dekha?');
      await open(openedServer);
      await screen.findByText('part 1 dekha?');
      await sendOwn('haan', 903);
      openedServer.peerReadsThrough(2);
      await openedServer.scope.queryClient.refetchQueries();
      expect(await screen.findByText(/· Seen$/)).toBeOnTheScreen();
      openedServer.peerReadsThrough(undefined);
      await openedServer.scope.queryClient.refetchQueries();
      expect(await screen.findByText(/· Sent$/)).toBeOnTheScreen();
      expect(screen.queryByText(/· Seen$/)).toBeNull();
      await finish(openedServer);
    });

    it('shows nothing about reading under the other person’s messages, and no typing indicator', async () => {
      openedServer = talkServer();
      openedServer.peerSays('who is on part 2?');
      openedServer.peerReadsThrough(1);
      await open(openedServer);
      await screen.findByText('who is on part 2?');
      expect(screen.queryByText(/Seen|Sent|typing/i)).toBeNull();
      await finish(openedServer);
    });
  });

  describe('a friend who is typing (D-507)', () => {
    const dots = () => screen.queryByText(`${peer.displayName} is typing`);
    const hear = (server: ReturnType<typeof talkServer>, conversationId: string = conversation.conversationId) =>
      act(() => server.scope.friendTyping.heard(conversationId));

    it('shows three dots after the last message, and lets them go when nothing more comes', async () => {
      const server = talkServer();
      server.peerSays('who is on part 2?');
      await open(server);
      await screen.findByText('who is on part 2?');
      expect(dots()).toBeNull();
      await hear(server);
      expect(dots()).toBeOnTheScreen();
      await act(() => server.scope.friendTyping.clear());
      await waitFor(() => expect(dots()).toBeNull());
      await finish(server);
    });

    it('is shown in the chat it is about and in no other', async () => {
      const server = talkServer();
      server.peerSays('hello');
      await open(server);
      await screen.findByText('hello');
      await hear(server, id(777));
      expect(dots()).toBeNull();
      await finish(server);
    });

    it('gives its place to their message at once, and comes back with the next signal only', async () => {
      const server = talkServer();
      server.peerSays('hello');
      await open(server);
      await screen.findByText('hello');
      await hear(server);
      server.peerSays('are you there?');
      await server.scope.queryClient.refetchQueries();
      await screen.findByText('are you there?');
      // The signal was about this message, although it would stand for some seconds more.
      expect(server.scope.friendTyping.signalOf(conversation.conversationId)).toBeDefined();
      expect(dots()).toBeNull();
      await hear(server);
      expect(dots()).toBeOnTheScreen();
      await finish(server);
    });

    it('does not count what was heard before the chat opened: their message may be here already', async () => {
      const server = talkServer();
      server.scope.friendTyping.heard(conversation.conversationId);
      server.peerSays('are you there?');
      await open(server);
      await screen.findByText('are you there?');
      expect(server.scope.friendTyping.signalOf(conversation.conversationId)).toBeDefined();
      expect(dots()).toBeNull();
      await hear(server);
      expect(dots()).toBeOnTheScreen();
      await finish(server);
    });

    it('stays while the person’s own message goes out', async () => {
      const server = talkServer();
      server.peerSays('hello');
      await open(server);
      await screen.findByText('hello');
      await hear(server);
      await fireEvent.changeText(screen.getByLabelText(`Message ${peer.displayName}`), 'one second');
      await fireEvent.press(screen.getByRole('button', { name: 'Send message' }));
      await screen.findByText('one second');
      expect(dots()).toBeOnTheScreen();
      await finish(server);
    });

    it('is not shown once the chat has ended', async () => {
      const server = talkServer();
      server.peerSays('bye');
      server.peerLeaves();
      await open(server);
      await screen.findByText('bye');
      await hear(server);
      expect(dots()).toBeNull();
      await finish(server);
    });

    it('says the person is writing while they write words, not when the box is emptied or a message goes', async () => {
      const server = talkServer();
      server.peerSays('hello');
      const said = jest.spyOn(server.scope, 'noteWriting');
      await open(server);
      const box = await screen.findByLabelText(`Message ${peer.displayName}`);
      await fireEvent.changeText(box, '   ');
      expect(said).not.toHaveBeenCalled();
      await fireEvent.changeText(box, 'on my way');
      expect(said.mock.calls).toEqual([[conversation]]);
      await fireEvent.changeText(box, '');
      await fireEvent.changeText(box, 'on my way');
      said.mockClear();
      await fireEvent.press(screen.getByRole('button', { name: 'Send message' }));
      expect(said).not.toHaveBeenCalled();
      await finish(server);
    });
  });

  describe('replies, reactions and the message menu', () => {
    it('replies from the menu: the chip waits above the box, the reply names its original, and the quote shows', async () => {
      const server = talkServer();
      server.peerSays('who is on part 2?');
      await open(server);
      await screen.findByText('who is on part 2?');
      const { focus } = (TextInput as unknown as { prototype: { focus: jest.Mock } }).prototype;
      focus.mockClear();
      await openMenu('who is on part 2?');
      await fireEvent.press(await screen.findByRole('menuitem', { name: 'Reply' }));
      expect(await screen.findByText(`Replying to ${peer.displayName}`)).toBeOnTheScreen();
      // The cursor is in the box already.
      expect(focus).toHaveBeenCalledTimes(1);
      await fireEvent.changeText(screen.getByLabelText(`Message ${peer.displayName}`), 'part 2 abhi start kiya');
      await fireEvent.press(screen.getByRole('button', { name: 'Send message' }));
      await waitFor(() => expect(server.storedTexts()).toEqual(['who is on part 2?', 'part 2 abhi start kiya']));
      const sent = server.requests.find((request) => request.path.endsWith('/conversations/send'));
      expect(sent?.body['replyTo']).toBe(id(1001));
      // The chip is gone once the reply is sent, and the quote strip names the original.
      await waitFor(() => expect(screen.queryByTestId('reply-chip')).toBeNull());
      expect(
        await screen.findByRole('button', {
          name: `Reply to ${peer.displayName}: who is on part 2?. Go to the original message`,
        }),
      ).toBeOnTheScreen();
      await finish(server);
    });

    it('cancels a reply with its ✕, so the next message is not one', async () => {
      const server = talkServer();
      server.peerSays('hello');
      await open(server);
      await screen.findByText('hello');
      await openMenu('hello');
      await fireEvent.press(await screen.findByRole('menuitem', { name: 'Reply' }));
      await fireEvent.press(await screen.findByRole('button', { name: 'Cancel reply' }));
      expect(screen.queryByTestId('reply-chip')).toBeNull();
      await fireEvent.changeText(screen.getByLabelText(`Message ${peer.displayName}`), 'plain');
      await fireEvent.press(screen.getByRole('button', { name: 'Send message' }));
      await waitFor(() => expect(server.storedTexts()).toEqual(['hello', 'plain']));
      expect(server.requests.find((request) => request.path.endsWith('/conversations/send'))?.body).not.toHaveProperty(
        'replyTo',
      );
      await finish(server);
    });

    it('reacts from the menu, shows the chip with a count, and one tap on it takes yours off (#683)', async () => {
      const server = talkServer();
      server.peerSays('the far side bulges too');
      await open(server);
      await screen.findByText('the far side bulges too');
      await openMenu('the far side bulges too');
      await fireEvent.press(await screen.findByRole('togglebutton', { name: 'Heart' }));
      await waitFor(() => expect(server.reactionsOn(1)).toEqual([{ kind: 'heart', by: 'me' }]));
      expect(await screen.findByRole('button', { name: 'Heart, 1 person, including you' })).toBeOnTheScreen();
      server.peerReacts(1, 'heart');
      await server.scope.queryClient.refetchQueries();
      await fireEvent.press(await screen.findByRole('button', { name: 'Heart, 2 people, including you' }));
      await waitFor(() => expect(server.reactionsOn(1)).toEqual([{ kind: 'heart', by: 'peer' }]));
      // A tap on somebody else's says who.
      await fireEvent.press(await screen.findByRole('button', { name: 'Heart, 1 person' }));
      const who = within(await screen.findByLabelText('People who reacted'));
      expect(who.getByText(peer.displayName)).toBeOnTheScreen();
      expect(who.queryByText('You')).toBeNull();
      await finish(server);
    });

    it('offers Copy and Report on another person’s message, and Report opens the report about that message', async () => {
      const server = talkServer();
      server.peerSays('hello');
      await open(server);
      await screen.findByText('hello');
      await openMenu('hello');
      await fireEvent.press(await screen.findByRole('menuitem', { name: 'Copy' }));
      expect(mockCopy).toHaveBeenCalledWith('hello');
      // The lifted message goes last.
      await waitFor(() => expect(screen.queryByTestId('held-message', { includeHiddenElements: true })).toBeNull());
      await openMenu('hello');
      expect(await screen.findByRole('menuitem', { name: 'Report' })).toBeOnTheScreen();
      await fireEvent.press(screen.getByRole('menuitem', { name: 'Report' }));
      expect(await screen.findByText('Report abuse')).toBeOnTheScreen();
      expect(screen.getByText(new RegExp(peer.displayName + '’s message'))).toBeOnTheScreen();
      await finish(server);
    });

    it('replies and opens the menu from the keyboard, ignoring keys with a modifier', async () => {
      const server = talkServer();
      server.peerSays('keys');
      await open(server);
      await screen.findByText('keys');
      const row = screen.getByTestId('message-1');
      await fireEvent(row, 'keyDown', { key: 'r', ctrlKey: true, preventDefault: jest.fn() });
      expect(screen.queryByTestId('reply-chip')).toBeNull();
      await fireEvent(row, 'keyDown', { key: 'e', preventDefault: jest.fn() });
      expect(await screen.findByRole('menuitem', { name: 'Reply' })).toBeOnTheScreen();
      await fireEvent.press(screen.getByRole('menuitem', { name: 'Reply' }));
      await fireEvent(row, 'keyDown', { key: 'R', preventDefault: jest.fn() });
      expect(await screen.findByText(`Replying to ${peer.displayName}`)).toBeOnTheScreen();
      await finish(server);
    });

    it('offers no reply or reaction once the other person has left', async () => {
      const server = talkServer();
      server.peerSays('goodbye');
      await open(server);
      await screen.findByText('goodbye');
      server.peerLeaves();
      await server.scope.queryClient.refetchQueries();
      await screen.findByText(/left this chat/);
      await openMenu('goodbye');
      expect(await screen.findByRole('menuitem', { name: 'Copy' })).toBeOnTheScreen();
      expect(screen.queryByRole('menuitem', { name: 'Reply' })).toBeNull();
      expect(screen.queryByRole('togglebutton', { name: 'Heart' })).toBeNull();
      await finish(server);
    });

    it('says so when the message being answered is removed meanwhile, and sends the words without it', async () => {
      const server = talkServer();
      server.peerSays('soon removed');
      await open(server);
      await screen.findByText('soon removed');
      await openMenu('soon removed');
      await fireEvent.press(await screen.findByRole('menuitem', { name: 'Reply' }));
      expect(await screen.findByTestId('reply-chip')).toBeOnTheScreen();
      server.tombstone(1);
      await server.scope.queryClient.refetchQueries();
      expect(await screen.findByText('The message you answered was removed.')).toBeOnTheScreen();
      // Nothing to send yet, so there is only a way to put the note away.
      expect(screen.queryByRole('button', { name: 'Send without it' })).toBeNull();
      expect(screen.getByRole('button', { name: 'Cancel reply' })).toBeOnTheScreen();
      await fireEvent.changeText(screen.getByLabelText(`Message ${peer.displayName}`), 'a plain one');
      await fireEvent.press(screen.getByRole('button', { name: 'Send without it' }));
      await waitFor(() => expect(server.storedTexts()).toEqual([null, 'a plain one']));
      expect(server.requests.find((request) => request.path.endsWith('/conversations/send'))?.body).not.toHaveProperty(
        'replyTo',
      );
      await waitFor(() => expect(screen.queryByText('The message you answered was removed.')).toBeNull());
      await finish(server);
    });

    it('offers to send a refused reply without it, once the message it answers was removed before it went', async () => {
      const server = talkServer();
      server.peerSays('soon removed');
      await open(server);
      await screen.findByText('soon removed');
      await openMenu('soon removed');
      await fireEvent.press(await screen.findByRole('menuitem', { name: 'Reply' }));
      await screen.findByTestId('reply-chip');
      // The removal has not reached this reader yet when the reply goes.
      server.tombstone(1);
      await fireEvent.changeText(screen.getByLabelText(`Message ${peer.displayName}`), 'part 2 abhi start kiya');
      await fireEvent.press(screen.getByRole('button', { name: 'Send message' }));
      expect(await screen.findByText('The message you answered was removed.')).toBeOnTheScreen();
      // The same words would be refused again, so Try again is not offered.
      expect(screen.queryByRole('button', { name: 'Try again' })).toBeNull();
      expect(screen.getByRole('button', { name: 'Remove' })).toBeOnTheScreen();
      await fireEvent.press(screen.getByRole('button', { name: 'Send without it' }));
      await waitFor(() => expect(server.storedTexts()).toEqual([null, 'part 2 abhi start kiya']));
      await waitFor(() => expect(screen.queryByText('The message you answered was removed.')).toBeNull());
      await finish(server);
    });

    it('says the original is gone in a quote, and does not offer to jump', async () => {
      const server = talkServer();
      server.peerSays('soon removed');
      server.peerSays('an answer', 1);
      await open(server);
      await screen.findByText('an answer');
      server.tombstone(1);
      await server.scope.queryClient.refetchQueries();
      expect(await screen.findByText('Original message removed')).toBeOnTheScreen();
      expect(screen.queryByRole('button', { name: /Go to the original message/ })).toBeNull();
      await finish(server);
    });
  });

  it('does not offer Watch together once the other person has left', async () => {
    const server = talkServer();
    await open(server);
    await screen.findByText('No messages yet. Say hello.');
    await server.scope.api.conversations.send({
      version: 'direct-conversation.v1',
      commandId: id(903),
      conversation,
      body: { kind: 'content', target: { assetId: id(77), assetRevision: 1 } },
    });
    await server.scope.queryClient.refetchQueries();
    expect(await screen.findByRole('button', { name: 'Watch together' })).toBeOnTheScreen();
    server.peerLeaves();
    await server.scope.queryClient.refetchQueries();
    await screen.findByText(/left this chat/);
    expect(screen.queryByRole('button', { name: 'Watch together' })).toBeNull();
    await openCard();
    expect(screen.queryByRole('button', { name: 'Start thread' })).toBeNull();
    await finish(server);
  });

  it('starts a thread from a shared card with Watch together, for the same two people, and leaves the chat as it is', async () => {
    const server = talkServer();
    await open(server);
    await screen.findByText('No messages yet. Say hello.');
    const content = { assetId: id(77), assetRevision: 1 };
    await server.scope.api.conversations.send({
      version: 'direct-conversation.v1',
      commandId: id(902),
      conversation,
      body: { kind: 'content', target: content },
    });
    await server.scope.queryClient.refetchQueries();
    await fireEvent.press(await screen.findByRole('button', { name: 'Watch together' }));
    expect(await screen.findByText(/This chat stays as it is/)).toBeOnTheScreen();
    await fireEvent.press(screen.getByRole('button', { name: 'Start thread' }));
    await fireEvent.press(await screen.findByRole('button', { name: 'Open thread' }));
    const created = server.requests.filter((request) => request.path.endsWith('/threads/create'));
    expect(created).toHaveLength(1);
    expect(created[0]?.body).toMatchObject({ root: content, friendPersonIds: [peer.personId] });
    expect(mockPush).toHaveBeenCalledWith(
      `/threads/${createdThread.threadId}?m=${createdThread.membershipId}&r=${String(createdThread.membershipRevision)}`,
    );
    // The conversation is untouched: no message was sent by starting it.
    expect(server.messageCount()).toBe(1);
    await finish(server);
  });

  it('says nothing about why when the conversation is not available', async () => {
    const server = talkServer();
    server.failNext('/v1/social/conversations/read', 'unavailable');
    await open(server);
    expect(await screen.findByText('This conversation isn’t available')).toBeOnTheScreen();
    await fireEvent.press(screen.getByRole('link', { name: 'Back to Talk' }));
    expect(mockReplace).toHaveBeenCalledWith('/conversations');
    await finish(server);
  });

  it('asks a signed-out visitor to sign in', async () => {
    mockAccount = { status: 'signed_out', reason: 'none' };
    await render(
      <DisplayProvider value={{ width: 390, textScale: 1, reducedMotion: true }}>
        <ConversationScreen conversationId={conversation.conversationId} />
      </DisplayProvider>,
    );
    expect(screen.getByText('Sign in to read this conversation')).toBeOnTheScreen();
  });
});

describe('the header and the card behind the name', () => {
  it('shows who it is from Talk’s list while the chat itself is still being read', async () => {
    const server = talkServer();
    server.peerSays('hello');
    server.failNext('/v1/social/conversations/read', 'network');
    await open(server);
    expect(await screen.findByText('Can’t open this conversation')).toBeOnTheScreen();
    expect(await screen.findByRole('header', { name: peer.displayName })).toBeOnTheScreen();
    expect(screen.getByRole('button', { name: 'Back to Talk' })).toBeOnTheScreen();
    expect(screen.queryByRole('button', { name: /card$/ })).toBeNull();
    await finish(server);
  });

  it('says how many other chats have something new, and not this one', async () => {
    const server = talkServer();
    server.peerSays('hello');
    server.inviteToThread('Moon & tides');
    await open(server);
    await screen.findByText('hello');
    expect(await screen.findByRole('button', { name: 'Back to Talk, 1 chat waiting' })).toBeOnTheScreen();
    await finish(server);
  });

  it('offers their universe only when they share it', async () => {
    const closed = talkServer();
    await open(closed);
    await openCard();
    await waitFor(() => expect(closed.requests.some(({ path }) => path.endsWith('/visits/read'))).toBe(true));
    expect(screen.queryByRole('button', { name: /universe$/ })).toBeNull();
    await finish(closed);
    const server = talkServer();
    server.peerSharesUniverse();
    await open(server);
    await openCard();
    await fireEvent.press(await screen.findByRole('button', { name: `Visit ${peer.displayName}’s universe` }));
    expect(mockPush).toHaveBeenCalledWith(`/visit/${peer.handle}`);
    await finish(server);
  });

  it('lists the threads both are in, and opens one', async () => {
    const server = talkServer();
    server.bothInThread('Moon & tides');
    await open(server);
    await openCard();
    await fireEvent.press(await screen.findByRole('link', { name: /^Moon & tides, Thread · you and / }));
    expect(mockPush).toHaveBeenCalledWith(
      `/threads/${createdThread.threadId}?m=${createdThread.membershipId}&r=${String(createdThread.membershipRevision)}`,
    );
    await finish(server);
  });

  it('mutes from the card, which says so at once', async () => {
    const server = talkServer();
    await open(server);
    await openCard();
    await fireEvent.press(screen.getByRole('button', { name: 'Mute notifications' }));
    expect(await screen.findByRole('button', { name: 'Unmute notifications' })).toBeOnTheScreen();
    await finish(server);
  });

  it('leaves, and blocks, after one question, and goes back to Talk', async () => {
    const leaving = talkServer();
    await open(leaving);
    await openCard();
    await fireEvent.press(screen.getByRole('button', { name: 'Leave conversation' }));
    await fireEvent.press(screen.getByRole('button', { name: 'Leave conversation' }));
    await waitFor(() => expect(mockReplace).toHaveBeenCalledWith('/conversations'));
    await finish(leaving);
    mockReplace.mockClear();
    const blocking = talkServer();
    await open(blocking);
    await openCard();
    await fireEvent.press(screen.getByRole('button', { name: `Block ${peer.displayName}` }));
    await fireEvent.press(screen.getByRole('button', { name: `Block ${peer.displayName}` }));
    await waitFor(() => expect(mockReplace).toHaveBeenCalledWith('/conversations'));
    expect(blocking.requests.filter(({ path }) => path.endsWith('/friends/block'))).toHaveLength(1);
    await finish(blocking);
  });

  it('loses what can no longer be done when the friend leaves while the card is open', async () => {
    const server = talkServer();
    await open(server);
    await screen.findByText('No messages yet. Say hello.');
    await server.scope.api.conversations.send({
      version: 'direct-conversation.v1',
      commandId: id(905),
      conversation,
      body: { kind: 'content', target: { assetId: id(77), assetRevision: 1 } },
    });
    await server.scope.queryClient.refetchQueries();
    await screen.findByText('What one answer costs to serve');
    await openCard();
    expect(screen.getByRole('button', { name: 'Start thread' })).toBeOnTheScreen();
    server.peerLeaves();
    await server.scope.queryClient.refetchQueries();
    await waitFor(() => expect(screen.queryByRole('button', { name: 'Start thread' })).toBeNull());
    expect(screen.getByRole('button', { name: 'Leave conversation' })).toBeOnTheScreen();
    await finish(server);
  });

  it('has the list beside it on a desktop, so no way back, and opens the same card', async () => {
    const server = talkServer();
    await open(server, 1100);
    await openCard();
    expect(screen.queryByRole('button', { name: /^Back to Talk/ })).toBeNull();
    expect(screen.queryByTestId('chat-rail')).toBeNull();
    await finish(server);
  });

  it('has the panel beside it on a wide desktop', async () => {
    const server = talkServer();
    await open(server, 1440);
    expect(await screen.findByTestId('chat-rail')).toBeOnTheScreen();
    await finish(server);
  });
});

describe('the list beside a chat on a desktop can be put away (#1055)', () => {
  const list = () => screen.queryByLabelText('Conversations');
  const hide = () => screen.findByRole('button', { name: 'Hide the chat list' });
  const show = () => screen.findByRole('button', { name: /^Show the chat list/ });

  it('goes, with a button in the chat to bring it back', async () => {
    const server = talkServer();
    await open(server, 1440);
    await fireEvent.press(await hide());
    await waitFor(() => expect(list()).toBeNull());
    expect(screen.queryByRole('button', { name: /^Back to Talk/ })).toBeNull();
    expect(screen.getByTestId('chat-rail')).toBeOnTheScreen();
    await fireEvent.press(await show());
    expect(list()).toBeOnTheScreen();
    expect(screen.queryByRole('button', { name: /^Show the chat list/ })).toBeNull();
    await finish(server);
  });

  it('stays away in the next chat that is opened', async () => {
    const server = talkServer();
    await open(server, 1440, true);
    expect(await show()).toBeOnTheScreen();
    expect(list()).toBeNull();
    await finish(server);
  });

  it('changes nothing where there is no room for the list anyway', async () => {
    const server = talkServer();
    await open(server, 800, true);
    expect(await screen.findByRole('button', { name: /^Back to Talk/ })).toBeOnTheScreen();
    expect(screen.queryByRole('button', { name: /^Show the chat list/ })).toBeNull();
    await finish(server);
  });

  it('comes back for a search, because the results stand in it', async () => {
    const server = talkServer();
    server.peerSays('the tide was low');
    await open(server, 1440, true);
    await fireEvent.press(await screen.findByRole('button', { name: 'Search this chat' }));
    expect(await screen.findByLabelText(`Search in ${peer.displayName}`)).toBeOnTheScreen();
    expect(screen.queryByRole('button', { name: /^Show the chat list/ })).toBeNull();
    await finish(server);
  });
});

describe('a chat that a search opened at an old message (D-511)', () => {
  const long = () => {
    const server = talkServer();
    for (let n = 1; n <= 200; n += 1) server.peerSays(n === 12 ? 'the tide was low' : `message ${String(n)}`);
    return server;
  };
  const oldOne = {
    chatId: conversation.conversationId,
    messageId: id(1012),
    sequence: 12,
    around: `kch1_${'A'.repeat(25)}37`,
    words: 'tide',
  };

  it('shows what is around it, with the words marked and the way to what is between', async () => {
    const server = long();
    opensAtFound(oldOne);
    await open(server);
    expect(await screen.findByText('the tide was low')).toBeOnTheScreen();
    expect(screen.getByTestId('found-words')).toHaveTextContent('tide');
    expect(screen.getByText('message 13')).toBeOnTheScreen();
    expect(screen.getByText('message 200')).toBeOnTheScreen();
    expect(screen.queryByText('message 100')).toBeNull();
    await fireEvent.press(screen.getByRole('button', { name: 'Show the messages in between' }));
    expect(await screen.findByText('message 60')).toBeOnTheScreen();
    await finish(server);
  });

  it('does not say that the newest messages were read while it stands back there', async () => {
    Object.defineProperty(AppState, 'currentState', { value: 'active', configurable: true });
    const server = long();
    opensAtFound(oldOne);
    await open(server);
    await screen.findByText('the tide was low');
    // Long enough for a read mark to have been sent.
    await act(() => new Promise((resolve) => setTimeout(resolve, 300)));
    expect(server.readThrough()).toBe(0);
    await finish(server);
    const plain = long();
    await open(plain);
    await waitFor(() => expect(plain.readThrough()).toBe(200));
    await finish(plain);
  });

  it('opens at its end, with a word about it, when the message did not come', async () => {
    const server = long();
    server.failNext('/v1/social/conversations/history', 'server');
    opensAtFound(oldOne);
    await open(server);
    await fireEvent.press(await screen.findByRole('button', { name: 'Couldn’t open that message. Try again' }));
    expect(await screen.findByText('the tide was low')).toBeOnTheScreen();
    await finish(server);
  });

  it('is searched from its card on a phone, and in Talk’s column on a desktop', async () => {
    const server = long();
    await open(server);
    await openCard();
    await fireEvent.press(screen.getByRole('button', { name: 'Search this chat' }));
    await waitFor(() =>
      expect(mockPush).toHaveBeenCalledWith(`/conversations/search?in=${conversation.conversationId}`),
    );
    await screen.unmount();
    await open(server, 1440);
    await fireEvent.press(await screen.findByRole('button', { name: 'Search this chat' }));
    const field = await screen.findByLabelText(`Search in ${peer.displayName}`);
    await fireEvent.changeText(field, 'tide');
    await fireEvent.press(await screen.findByTestId(`found-${id(1012)}`));
    // It is this chat, so it stays open and goes to the message.
    expect(await screen.findByText('message 13')).toBeOnTheScreen();
    expect(mockPush).toHaveBeenCalledTimes(1);
    await finish(server);
  });
});
