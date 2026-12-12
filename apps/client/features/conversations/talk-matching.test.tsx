import type * as React from 'react';
import type * as ReactNative from 'react-native';
import { fireEvent, render, screen } from '@testing-library/react-native';
import type { AccountScope } from '@knowscroll/client-core';
import type { MatchInvite, MatchmakerOptIn, RoomListItem } from '@knowscroll/contracts';
import { DisplayProvider, TalkThemeProvider } from '@knowscroll/ui';
import { engineRoom, id, person, privateRoom } from '../rooms/room-fixtures';
import { TalkList } from './conversations-screen';

jest.mock('expo-router', () => ({
  useRouter: () => ({ navigate: jest.fn(), push: jest.fn(), replace: jest.fn(), canGoBack: () => false }),
}));
let mockRooms: readonly RoomListItem[] = [];
let mockOptIn: MatchmakerOptIn | undefined;
let mockInvites: readonly MatchInvite[] = [];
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
  useRoomList: () => ({ items: mockRooms, loading: false, failed: false, retry: jest.fn() }),
}));
jest.mock('../rooms/use-matching', () => ({
  useMatchingOptIn: () => ({ optIn: mockOptIn, loading: false, failed: mockOptIn === undefined }),
  useMatchInvites: () => ({ items: mockInvites, failed: false }),
}));
// The sheet and the card have their own tests; here the list only has to open the one and draw the other.
jest.mock('../rooms/matching-sheet', () => {
  const { Text } = jest.requireActual<typeof ReactNative>('react-native');
  return {
    MatchingSheet: ({ visible }: { visible: boolean }) =>
      visible ? <Text testID="fake-matching-sheet">sheet</Text> : null,
  };
});
jest.mock('../rooms/match-invite-card', () => {
  const { Text } = jest.requireActual<typeof ReactNative>('react-native');
  return {
    MatchInviteCard: ({ invite }: { invite: MatchInvite }) => <Text testID="fake-invite-card">{invite.room.name}</Text>,
  };
});
jest.mock('../rooms/new-private-room-sheet', () => ({ NewPrivateRoomSheet: () => null }));

const scope = {} as unknown as AccountScope;
const wrap = (node: React.ReactNode) =>
  render(
    <DisplayProvider value={{ width: 390, textScale: 1, reducedMotion: true }}>
      <TalkThemeProvider>{node}</TalkThemeProvider>
    </DisplayProvider>,
  );
const optIn = (patch: Partial<MatchmakerOptIn> = {}): MatchmakerOptIn => ({
  version: 'matchmaker.v1',
  scope: { accountId: id(2), privacyEpoch: 1 },
  enabled: false,
  notifyOnMatch: true,
  profileClaimed: true,
  ...patch,
});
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
  mockOptIn = undefined;
  mockInvites = [];
});

describe('Talk and matching (V6_P01, V6_P02)', () => {
  it('offers matching to a person who has said nothing and is in no engine room, and opens the sheet', async () => {
    mockOptIn = optIn();
    mockRooms = [listed('private')];
    await wrap(<TalkList scope={scope} />);
    expect(screen.queryByTestId('fake-matching-sheet')).toBeNull();
    await fireEvent.press(screen.getByRole('button', { name: 'Meet people who read what you read' }));
    expect(screen.getByTestId('fake-matching-sheet')).toBeOnTheScreen();
  });

  it('offers it on the first-visit screen too, where there is no room at all', async () => {
    mockOptIn = optIn();
    await wrap(<TalkList scope={scope} />);
    expect(screen.getByText('No conversations yet')).toBeOnTheScreen();
    await fireEvent.press(screen.getByRole('button', { name: 'Meet people who read what you read' }));
    expect(screen.getByTestId('fake-matching-sheet')).toBeOnTheScreen();
  });

  it('offers nothing once matching is on, once the person is in an engine room, or while the opt-in is not known', async () => {
    mockRooms = [listed('private')];
    mockOptIn = optIn({ enabled: true });
    await wrap(<TalkList scope={scope} />);
    expect(screen.queryByRole('button', { name: 'Meet people who read what you read' })).toBeNull();
    await screen.unmount();
    mockOptIn = optIn();
    mockRooms = [listed('engine')];
    await wrap(<TalkList scope={scope} />);
    expect(screen.queryByRole('button', { name: 'Meet people who read what you read' })).toBeNull();
    await screen.unmount();
    mockOptIn = undefined;
    mockRooms = [listed('private')];
    await wrap(<TalkList scope={scope} />);
    expect(screen.queryByRole('button', { name: 'Meet people who read what you read' })).toBeNull();
  });

  it('draws a card for each room the person was matched into, above the list, even when nothing else is in Talk', async () => {
    mockOptIn = optIn({ enabled: true });
    mockInvites = [card()];
    await wrap(<TalkList scope={scope} />);
    expect(screen.getByTestId('fake-invite-card')).toHaveTextContent('Black Hole Hours');
    // A person with an invitation is not on the first-visit screen.
    expect(screen.queryByText('No conversations yet')).toBeNull();
  });

  it('draws the card above the Rooms list', async () => {
    mockOptIn = optIn({ enabled: true });
    mockRooms = [listed('private')];
    mockInvites = [card()];
    await wrap(<TalkList scope={scope} />);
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
    expect(order.indexOf('fake-invite-card')).toBeLessThan(order.indexOf('talk-new-private-room'));
  });
});
