import type * as React from 'react';
import { fireEvent, render, screen } from '@testing-library/react-native';
import { DisplayProvider } from '@knowscroll/ui';
import { AllThreadsScreen } from './all-threads-screen';
import { id, member, privateMember, privateRoom, workspaceValue } from './room-fixtures';
import { RoomWorkspaceContext } from './room-workspace-context';

const mockPush = jest.fn();
jest.mock('expo-router', () => ({
  useRouter: () => ({ navigate: jest.fn(), push: mockPush, replace: jest.fn(), canGoBack: () => false }),
  useIsFocused: () => true,
  useFocusEffect: () => undefined,
}));
jest.mock('react-native-safe-area-context', () => ({
  useSafeAreaInsets: () => ({ top: 0, bottom: 0, left: 0, right: 0 }),
}));
jest.mock('../../providers/account-scope', () => ({
  useAccountScope: () => ({ state: { status: 'signed_in', scope: {} }, manager: {} }),
}));
// The forum list (sorted, with figures) is read apart from the room; until it arrives the room's own list stands.
jest.mock('./use-room', () => ({ ...jest.requireActual<object>('./use-room'), useRoomTopics: () => undefined }));

const discussions = [
  {
    discussionId: id(10),
    kind: 'topic' as const,
    title: 'Offline inference',
    pinned: false,
    lastActivityAt: '2026-10-24T08:00:00.000Z',
    replyCount: 0,
  },
  {
    discussionId: id(11),
    kind: 'topic' as const,
    title: 'What one answer costs to serve',
    pinned: true,
    lastActivityAt: '2026-10-24T07:00:00.000Z',
    replyCount: 0,
    root: {
      status: 'available' as const,
      target: { assetId: id(30), assetRevision: 1 },
      metadata: { kind: 'reel' as const, title: 'What one answer costs', summary: '', language: 'en' },
    },
    startedBy: { kind: 'person' as const, personId: id(40), handle: 'ci.ravi', displayName: 'Ravi' },
  },
];
const wrap = (patch: Parameters<typeof workspaceValue>[0]) =>
  render(
    <DisplayProvider value={{ width: 390, textScale: 1, reducedMotion: true }}>
      <RoomWorkspaceContext.Provider value={workspaceValue(patch)}>
        <AllThreadsScreen roomId={id(1)} />
      </RoomWorkspaceContext.Provider>
    </DisplayProvider>,
  );

describe('all the threads of a room', () => {
  beforeEach(() => mockPush.mockClear());

  it('lists the discussions with the pinned one marked, with the sorts and tags that live only here, and opens one', async () => {
    await wrap({ view: privateMember('maker', { discussions, room: { ...privateRoom, roomId: id(1) } }) });
    expect(screen.getByText('Threads')).toBeOnTheScreen();
    expect(screen.getByText('Pinned by the maker')).toBeOnTheScreen();
    expect(screen.getByText('Reel · started by Ravi · No replies yet')).toBeOnTheScreen();
    for (const sort of ['hot', 'new', 'unanswered']) expect(screen.getByTestId(`sort-${sort}`)).toBeOnTheScreen();
    await fireEvent.press(screen.getByTestId(`discussion-${id(11)}`));
    expect(mockPush).toHaveBeenCalledWith(`/rooms/${id(1)}/t/${id(11)}`);
  });

  it('says honestly that a room with nothing in it is empty, and never fills it', async () => {
    await wrap({ view: member() });
    expect(screen.getByText('Nothing here yet')).toBeOnTheScreen();
  });

  it('offers to share and to start a topic while the room is open, and neither once it is closed', async () => {
    await wrap({ view: member() });
    expect(screen.getByRole('button', { name: 'Share into room' })).toBeOnTheScreen();
    expect(screen.getByRole('button', { name: 'New topic' })).toBeOnTheScreen();
    await wrap({ view: member({ canPost: false, room: { ...member().room, status: 'closed' } }) });
    expect(screen.queryByRole('button', { name: 'Share into room' })).toBeNull();
    expect(screen.queryByRole('button', { name: 'New topic' })).toBeNull();
  });

  it('says a room the person is not in has no threads for them', async () => {
    await wrap({ view: undefined as never, state: { phase: 'unavailable', view: undefined } });
    expect(screen.getByText('These threads aren’t available')).toBeOnTheScreen();
  });
});
