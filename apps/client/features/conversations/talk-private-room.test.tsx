import type * as React from 'react';
import type * as ReactNative from 'react-native';
import { fireEvent, render, screen } from '@testing-library/react-native';
import type { AccountScope } from '@knowscroll/client-core';
import type { RoomListItem } from '@knowscroll/contracts';
import { DisplayProvider, TalkThemeProvider } from '@knowscroll/ui';
import { id, room } from '../rooms/room-fixtures';
import { EmptyTalk } from './empty-talk-screen';
import { StartButton, useStartSomething } from './start-something';
import { TalkList, useTalkLists } from './talk-list';

const mockPush = jest.fn();
jest.mock('expo-router', () => ({
  useRouter: () => ({ navigate: jest.fn(), push: mockPush, replace: jest.fn(), canGoBack: () => false }),
}));
let mockRooms: readonly RoomListItem[] = [];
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
// Matching has its own tests (talk-matching.test.tsx); here the person has said nothing and none is offered.
jest.mock('../rooms/use-matching', () => ({
  useMatchingOptIn: () => ({ optIn: undefined, loading: false, failed: true }),
  useMatchInvites: () => ({ items: [], failed: false }),
}));
jest.mock('./start-from-talk-sheet', () => ({ StartFromTalkSheet: () => null }));
// The sheet has its own tests; here it only has to open, say a room was made, and keep what it holds across Talk's own re-renders.
jest.mock('../rooms/new-private-room-sheet', () => {
  const { Pressable, Text, View } = jest.requireActual<typeof ReactNative>('react-native');
  const { useState } = jest.requireActual<typeof React>('react');
  return {
    NewPrivateRoomSheet: ({ visible, onMade }: { visible: boolean; onMade: (roomId: string) => void }) => {
      // Stands for the sheet's "ready" step, which lives in the sheet's own state.
      const [ready, setReady] = useState(false);
      return visible ? (
        <View>
          <Pressable testID="fake-new-room-sheet" onPress={() => onMade('0199d000-0000-7000-8000-000000000077')} />
          <Pressable testID="fake-make-room" onPress={() => setReady(true)} />
          {ready ? <Text testID="fake-room-ready">ready</Text> : null}
        </View>
      ) : null;
    },
  };
});

const scope = {} as unknown as AccountScope;
const framed = (node: React.ReactNode) => (
  <DisplayProvider value={{ width: 390, textScale: 1, reducedMotion: true }}>
    <TalkThemeProvider>{node}</TalkThemeProvider>
  </DisplayProvider>
);
const wrap = (node: React.ReactNode) => render(framed(node));
/** Talk's + and its list, as the page puts them together. */
function Talk() {
  const start = useStartSomething(scope);
  return (
    <>
      <StartButton start={start} />
      <TalkList scope={scope} lists={useTalkLists(scope)} empty={<EmptyTalk start={start} />} />
      {start.sheets}
    </>
  );
}
async function openRoomSheet() {
  await fireEvent.press(screen.getByRole('button', { name: 'Start something' }));
  await fireEvent.press(screen.getByRole('button', { name: /^New private room/ }));
  await screen.findByTestId('fake-new-room-sheet');
}
const listed = (kind: 'engine' | 'private'): RoomListItem => ({
  room: { ...room, kind },
  standing: 'member',
  notify: 'mentions',
});

afterEach(() => {
  mockPush.mockClear();
  mockRooms = [];
});

describe('making a private room from Talk (V6_03 Q9)', () => {
  it('is behind the +, and lands in the room once it is made', async () => {
    mockRooms = [listed('engine')];
    await wrap(<Talk />);
    expect(screen.getByText('Rooms')).toBeOnTheScreen();
    await openRoomSheet();
    await fireEvent.press(screen.getByTestId('fake-new-room-sheet'));
    expect(mockPush).toHaveBeenCalledWith('/rooms/0199d000-0000-7000-8000-000000000077');
    expect(screen.queryByTestId('fake-new-room-sheet')).toBeNull();
  });

  it('keeps the sheet on its ready step when the new room reaches the list, even for a person with nothing in Talk yet', async () => {
    const view = await wrap(<Talk />);
    expect(screen.getByText('No chats yet')).toBeOnTheScreen();
    await openRoomSheet();
    await fireEvent.press(screen.getByTestId('fake-make-room'));
    expect(screen.getByTestId('fake-room-ready')).toBeOnTheScreen();
    // The room is made, so Talk's list is read again and the first-visit screen gives way to the list.
    mockRooms = [listed('private')];
    await view.rerender(framed(<Talk />));
    expect(screen.getByText('Rooms')).toBeOnTheScreen();
    expect(screen.getByTestId('fake-room-ready')).toBeOnTheScreen();
  });

  it('marks a private room’s row "Private" and no other', async () => {
    mockRooms = [listed('private'), { ...listed('engine'), room: { ...room, roomId: id(2), kind: 'engine' } }];
    await wrap(<Talk />);
    expect(screen.getAllByText('Private')).toHaveLength(1);
  });
});
