import type * as React from 'react';
import type * as ReactNative from 'react-native';
import { fireEvent, render, screen } from '@testing-library/react-native';
import type { AccountScope } from '@knowscroll/client-core';
import type { MatchInvite, RoomListItem } from '@knowscroll/contracts';
import { DisplayProvider, TalkThemeProvider } from '@knowscroll/ui';
import { engineRoom, id, person, privateRoom } from '../rooms/room-fixtures';
import { EmptyTalk } from './empty-talk-screen';
import type { StartSomething } from './start-something';
import { TalkList, useTalkLists } from './talk-list';

jest.mock('expo-router', () => ({
  useRouter: () => ({ navigate: jest.fn(), push: jest.fn(), replace: jest.fn(), canGoBack: () => false }),
}));
let mockRooms: readonly RoomListItem[] = [];
let mockInvites: readonly MatchInvite[] = [];
let mockRoomsLoading = false;
jest.mock('./use-talk-inbox', () => ({
  useTalkInbox: () => ({
    items: [],
    loading: false,
    failed: false,
    hasMore: false,
    loadingMore: false,
    loadMore: jest.fn(),
    retry: jest.fn(),
  }),
}));
jest.mock('../threads/use-thread-inbox', () => ({
  useThreadInbox: () => ({ items: [], loading: false, failed: false, retry: jest.fn() }),
}));
jest.mock('../rooms/use-room', () => ({
  useRoomList: () => ({ items: mockRooms, loading: mockRoomsLoading, failed: false, retry: jest.fn() }),
}));
jest.mock('../rooms/use-matching', () => ({
  useMatchInvites: () => ({ items: mockInvites, failed: false }),
}));
// The card has its own tests; here the list only has to draw it.
jest.mock('../rooms/match-invite-card', () => {
  const { Text } = jest.requireActual<typeof ReactNative>('react-native');
  return {
    MatchInviteCard: ({ invite }: { invite: MatchInvite }) => <Text testID="fake-invite-card">{invite.room.name}</Text>,
  };
});

const scope = {} as unknown as AccountScope;
const wrap = (node: React.ReactNode) =>
  render(
    <DisplayProvider value={{ width: 390, textScale: 1, reducedMotion: true }}>
      <TalkThemeProvider>{node}</TalkThemeProvider>
    </DisplayProvider>,
  );
const start: StartSomething = { open: jest.fn(), messageFriend: jest.fn(), meet: undefined, sheets: null };
/** The list with the first-visit screen in it, as on a phone. */
function Listed({ start }: { readonly start: StartSomething }) {
  return <TalkList scope={scope} lists={useTalkLists(scope)} empty={<EmptyTalk start={start} />} />;
}
const listed = (kind: 'private' | 'engine'): RoomListItem => ({
  room: kind === 'engine' ? engineRoom : privateRoom,
  standing: 'member',
  notify: 'mentions',
});
const card = (): MatchInvite => ({
  inviteId: id(40),
  roomId: engineRoom.roomId,
  sentAt: '2026-12-10T21:00:00.000Z',
  expiresAt: '2026-12-13T21:00:00.000Z',
  room: {
    name: 'Black Hole Hours',
    description: 'For five people.',
    look: engineRoom.identity.kit,
    topic: { kind: 'planet', id: 'black-holes', title: 'Black holes' },
    open: false,
    full: false,
    closedToYou: false,
    readers: 5,
    yes: 1,
    yesPeople: [person(51, 'Lena')],
    residents: [],
  },
});

afterEach(() => {
  mockRooms = [];
  mockInvites = [];
  mockRoomsLoading = false;
});

describe('Talk and matching (V6_P01, V6_P02)', () => {
  it('offers matching on the first-visit screen, and nowhere in the list: that is behind the +', async () => {
    const meet = jest.fn();
    await wrap(<Listed start={{ ...start, meet }} />);
    expect(screen.getByText('No chats yet')).toBeOnTheScreen();
    await fireEvent.press(screen.getByRole('button', { name: 'Meet people who read what you read' }));
    expect(meet).toHaveBeenCalledTimes(1);
    await screen.unmount();
    mockRooms = [listed('private')];
    await wrap(<Listed start={{ ...start, meet }} />);
    expect(screen.queryByRole('button', { name: 'Meet people who read what you read' })).toBeNull();
    expect(screen.queryByRole('button', { name: 'New private room' })).toBeNull();
  });

  it('draws a card for each room the person was matched into, above the list, even when nothing else is in Talk', async () => {
    mockInvites = [card()];
    await wrap(<Listed start={start} />);
    expect(screen.getByTestId('fake-invite-card')).toHaveTextContent('Black Hole Hours');
    // A person with an invitation is not on the first-visit screen.
    expect(screen.queryByText('No chats yet')).toBeNull();
  });

  it('doesn’t say there is nothing while the rooms are still being read', async () => {
    mockRoomsLoading = true;
    await wrap(<Listed start={start} />);
    expect(screen.queryByText('No chats yet')).toBeNull();
    expect(screen.getByLabelText('Loading your chats')).toBeOnTheScreen();
  });

  it('draws the card above the Rooms list', async () => {
    mockRooms = [listed('private')];
    mockInvites = [card()];
    await wrap(<Listed start={start} />);
    // The tree's testIDs in the order they are drawn.
    const order: string[] = [];
    const walk = (node: unknown): void => {
      if (node === null || typeof node !== 'object') return;
      if (Array.isArray(node)) return node.forEach(walk);
      const { props, children } = node as { props?: { testID?: unknown }; children?: unknown };
      if (typeof props?.testID === 'string') order.push(props.testID);
      walk(children);
    };
    walk(screen.toJSON());
    expect(order.indexOf('fake-invite-card')).toBeGreaterThanOrEqual(0);
    expect(order.indexOf('fake-invite-card')).toBeLessThan(order.indexOf(`talk-room-${privateRoom.roomId}`));
  });
});
