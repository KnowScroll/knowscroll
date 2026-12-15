import type * as ReactNative from 'react-native';
import { QueryClientProvider } from '@tanstack/react-query';
import { fireEvent, render, screen, waitFor } from '@testing-library/react-native';
import { conversation, peer, talkServer } from '@knowscroll/client-core/talk-fixture';
import type { MatchmakerOptIn, RoomListItem } from '@knowscroll/contracts';
import { DisplayProvider, TalkThemeProvider } from '@knowscroll/ui';
import { engineRoom, id, privateRoom } from '../rooms/room-fixtures';
import { conversationHref, newConversationHref } from './conversation-links';
import { StartButton, useStartSomething } from './start-something';

const mockPush = jest.fn();
let mockRooms: readonly RoomListItem[] = [];
let mockOptIn: MatchmakerOptIn | undefined;
jest.mock('expo-router', () => ({ useRouter: () => ({ push: mockPush }) }));
jest.mock('../../providers/account-scope', () => ({ useAccountInitial: () => 'A' }));
jest.mock('../../platform/command-id', () => ({
  newCommandId: () => jest.requireActual<{ randomUUID: () => string }>('node:crypto').randomUUID(),
}));
let mockRoomsRead = { loading: false, failed: false };
jest.mock('../rooms/use-room', () => ({ useRoomList: () => ({ items: mockRooms, ...mockRoomsRead }) }));
jest.mock('../rooms/use-matching', () => ({ useMatchingOptIn: () => ({ optIn: mockOptIn, loading: false }) }));
// The two room sheets have their own tests; here they only have to open, and say that a room was made.
jest.mock('../rooms/matching-sheet', () => {
  const { Text } = jest.requireActual<typeof ReactNative>('react-native');
  return { MatchingSheet: ({ visible }: { visible: boolean }) => (visible ? <Text>matching sheet</Text> : null) };
});
jest.mock('../rooms/new-private-room-sheet', () => {
  const { Pressable } = jest.requireActual<typeof ReactNative>('react-native');
  return {
    NewPrivateRoomSheet: ({ visible, onMade }: { visible: boolean; onMade: (roomId: string) => void }) =>
      visible ? (
        <Pressable testID="fake-make-room" onPress={() => onMade('0199d000-0000-7000-8000-000000000077')} />
      ) : null,
  };
});

const optIn = (patch: Partial<MatchmakerOptIn> = {}): MatchmakerOptIn => ({
  version: 'matchmaker.v1',
  scope: { accountId: id(2), privacyEpoch: 1 },
  enabled: false,
  notifyOnMatch: true,
  profileClaimed: true,
  ...patch,
});
const listed = (kind: 'private' | 'engine', standing: RoomListItem['standing'] = 'member'): RoomListItem => ({
  room: kind === 'engine' ? engineRoom : privateRoom,
  standing,
  notify: 'mentions',
});

function Top({ server }: { readonly server: ReturnType<typeof talkServer> }) {
  const start = useStartSomething(server.scope);
  return (
    <>
      <StartButton start={start} />
      {start.sheets}
    </>
  );
}

async function open(server = talkServer()) {
  await render(
    <QueryClientProvider client={server.scope.queryClient}>
      <DisplayProvider value={{ width: 390, textScale: 1, reducedMotion: true }}>
        <TalkThemeProvider>
          <Top server={server} />
        </TalkThemeProvider>
      </DisplayProvider>
    </QueryClientProvider>,
  );
  await fireEvent.press(screen.getByRole('button', { name: 'Start something' }));
  await screen.findByRole('header', { name: 'Start something' });
  return server;
}
const row = (name: RegExp) => screen.getByRole('button', { name });

beforeEach(() => {
  mockPush.mockClear();
  mockRooms = [];
  mockRoomsRead = { loading: false, failed: false };
  mockOptIn = undefined;
});

describe('Start something', () => {
  it('says what each way in does, and offers matching only when it can be', async () => {
    const server = await open();
    for (const name of [
      'Message a friend, Pick a friend and say hello',
      'Start a thread, Read a series with friends, part by part',
      'New private room, Only people who are invited can join',
      'Invite a friend to KnowScroll, Send a link to join',
    ])
      expect(screen.getByRole('button', { name })).toBeOnTheScreen();
    expect(screen.queryByRole('button', { name: /^Meet people/ })).toBeNull();
    server.scope.end();
  });

  it.each([
    ['has not said yes, and is in no such room', () => optIn(), [], true],
    ['was only invited to one', () => optIn(), [listed('engine', 'invited')], true],
    ['is in a room of readers already', () => optIn(), [listed('engine')], false],
    ['said yes before', () => optIn({ enabled: true }), [], false],
  ] as const)('somebody who %s', async (_, answer, rooms, offered) => {
    mockOptIn = answer();
    mockRooms = rooms;
    const server = await open();
    const meet = screen.queryByRole('button', { name: /^Meet people who read what you read/ });
    expect(meet !== null).toBe(offered);
    if (meet !== null) {
      await fireEvent.press(meet);
      expect(await screen.findByText('matching sheet')).toBeOnTheScreen();
    }
    server.scope.end();
  });

  it.each([
    { loading: true, failed: false },
    { loading: false, failed: true },
  ])('does not offer matching while the rooms are not known: %o', async (read) => {
    mockOptIn = optIn();
    mockRoomsRead = read;
    const server = await open();
    expect(screen.queryByRole('button', { name: /^Meet people/ })).toBeNull();
    server.scope.end();
  });

  it('opens a new chat with the friend who is picked, and makes nothing', async () => {
    const server = await open();
    await fireEvent.press(row(/^Message a friend/));
    expect(await screen.findByRole('header', { name: 'Message a friend' })).toBeOnTheScreen();
    expect(screen.queryByRole('header', { name: 'Start something' })).toBeNull();
    await fireEvent.press(await screen.findByRole('button', { name: new RegExp(`^${peer.displayName}`) }));
    await waitFor(() => expect(mockPush).toHaveBeenCalledWith(newConversationHref(peer.personId)));
    expect(server.requests.filter(({ path }) => path.endsWith('/conversations/start'))).toHaveLength(0);
    server.scope.end();
  });

  it('opens the chat that is there already', async () => {
    const server = talkServer();
    server.peerSays('hi');
    await open(server);
    await fireEvent.press(row(/^Message a friend/));
    await fireEvent.press(await screen.findByRole('button', { name: new RegExp(`^${peer.displayName}`) }));
    await waitFor(() => expect(mockPush).toHaveBeenCalledWith(conversationHref(conversation)));
    server.scope.end();
  });

  it('goes into the room that was just made', async () => {
    const server = await open();
    await fireEvent.press(row(/^New private room/));
    await fireEvent.press(await screen.findByTestId('fake-make-room'));
    await waitFor(() => expect(mockPush).toHaveBeenCalledWith(expect.stringContaining('000000000077')));
    server.scope.end();
  });

  it('leads to the page with the link for somebody who is not here yet', async () => {
    const server = await open();
    await fireEvent.press(row(/^Invite a friend to KnowScroll/));
    await waitFor(() => expect(mockPush).toHaveBeenCalledWith('/friends'));
    server.scope.end();
  });
});
