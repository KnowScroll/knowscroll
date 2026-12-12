import type * as React from 'react';
import type * as ReactNative from 'react-native';
import { fireEvent, render, screen } from '@testing-library/react-native';
import type { AccountScope } from '@knowscroll/client-core';
import { conversation, peer } from '@knowscroll/client-core/talk-fixture';
import type { RoomListItem } from '@knowscroll/contracts';
import { DisplayProvider, TalkThemeProvider } from '@knowscroll/ui';
import { id, room } from '../rooms/room-fixtures';
import { TalkList } from './conversations-screen';

const mockPush = jest.fn();
jest.mock('expo-router', () => ({
  useRouter: () => ({ navigate: jest.fn(), push: mockPush, replace: jest.fn(), canGoBack: () => false }),
}));
let mockRooms: readonly RoomListItem[] = [];
let mockPeople: readonly unknown[] = [];
jest.mock('./use-talk-inbox', () => ({
  useTalkInbox: () => ({
    items: mockPeople,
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
// Matching has its own tests (talk-matching.test.tsx); here the person has said nothing and none is offered.
jest.mock('../rooms/use-matching', () => ({
  useMatchingOptIn: () => ({ optIn: undefined, loading: false, failed: true }),
  useMatchInvites: () => ({ items: [], failed: false }),
}));
// The sheet has its own tests; here it only has to open, and to say a room was made.
jest.mock('../rooms/new-private-room-sheet', () => {
  const { Pressable } = jest.requireActual<typeof ReactNative>('react-native');
  return {
    NewPrivateRoomSheet: ({ visible, onMade }: { visible: boolean; onMade: (roomId: string) => void }) =>
      visible ? (
        <Pressable testID="fake-new-room-sheet" onPress={() => onMade('0199d000-0000-7000-8000-000000000077')} />
      ) : null,
  };
});

const scope = {} as unknown as AccountScope;
const wrap = (node: React.ReactNode) =>
  render(
    <DisplayProvider value={{ width: 390, textScale: 1, reducedMotion: true }}>
      <TalkThemeProvider>{node}</TalkThemeProvider>
    </DisplayProvider>,
  );
const listed = (kind: 'library' | 'private'): RoomListItem => ({
  room: { ...room, kind },
  standing: 'member',
  notify: 'mentions',
});

afterEach(() => {
  mockPush.mockClear();
  mockRooms = [];
  mockPeople = [];
});

describe('making a private room from Talk (V6_03 Q9)', () => {
  it('has a New private room button in the Rooms section, which opens the sheet, and lands in the room once it is made', async () => {
    mockRooms = [listed('library')];
    await wrap(<TalkList scope={scope} />);
    expect(screen.getByText('ROOMS')).toBeOnTheScreen();
    expect(screen.queryByTestId('fake-new-room-sheet')).toBeNull();
    await fireEvent.press(screen.getByRole('button', { name: 'New private room' }));
    await fireEvent.press(screen.getByTestId('fake-new-room-sheet'));
    expect(mockPush).toHaveBeenCalledWith('/rooms/0199d000-0000-7000-8000-000000000077');
    expect(screen.queryByTestId('fake-new-room-sheet')).toBeNull();
  });

  it('has the button when the person has a conversation but no room yet, and then draws no Rooms label', async () => {
    mockPeople = [{ conversation, peer, latestMessageSequence: 0, own: { readThroughSequence: 0, muted: false } }];
    await wrap(<TalkList scope={scope} />);
    expect(screen.queryByText('ROOMS')).toBeNull();
    await fireEvent.press(screen.getByRole('button', { name: 'New private room' }));
    expect(screen.getByTestId('fake-new-room-sheet')).toBeOnTheScreen();
  });

  it('has it on the first-visit screen too, beside the two ways to start a conversation', async () => {
    await wrap(<TalkList scope={scope} />);
    expect(screen.getByText('No conversations yet')).toBeOnTheScreen();
    await fireEvent.press(screen.getByRole('button', { name: 'New private room' }));
    expect(screen.getByTestId('fake-new-room-sheet')).toBeOnTheScreen();
  });

  it('marks a private room’s row "Private" and no other', async () => {
    mockRooms = [listed('private'), { ...listed('library'), room: { ...room, roomId: id(2), kind: 'library' } }];
    await wrap(<TalkList scope={scope} />);
    expect(screen.getAllByText('Private')).toHaveLength(1);
  });
});
