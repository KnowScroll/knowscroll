import type * as React from 'react';
import { fireEvent, render, screen, within } from '@testing-library/react-native';
import type { RoomListItem } from '@knowscroll/contracts';
import { DisplayProvider } from '@knowscroll/ui';
import { channelsState, id, member, membersState, room, roomState, workspaceValue } from './room-fixtures';
import { RoomWorkspace } from './room-workspace';

const mockPush = jest.fn();
const mockReplace = jest.fn();
const mockNavigate = jest.fn();
const mockPath = { current: `/rooms/${id(1)}`, discussionId: undefined as string | undefined };
jest.mock('expo-router', () => ({
  useRouter: () => ({ navigate: mockNavigate, push: mockPush, replace: mockReplace, canGoBack: () => false }),
  usePathname: () => mockPath.current,
  useGlobalSearchParams: () => (mockPath.discussionId === undefined ? {} : { discussionId: mockPath.discussionId }),
  useIsFocused: () => true,
}));
jest.mock('react-native-safe-area-context', () => ({
  useSafeAreaInsets: () => ({ top: 0, bottom: 0, left: 0, right: 0 }),
}));
const mockAccount = { current: { status: 'signed_in', scope: {} } as { status: string; scope?: object } };
jest.mock('../../providers/account-scope', () => ({
  useAccountScope: () => ({ state: mockAccount.current, manager: {} }),
}));
const mockRoom = { current: workspaceValue() };
const mockRooms: RoomListItem[] = [
  { room, standing: 'member' },
  {
    room: {
      ...room,
      roomId: id(2),
      name: 'Sunday physics gang',
      kind: 'private' as const,
      joinRule: 'invite_only' as const,
    },
    standing: 'member',
  },
  { room: { ...room, roomId: id(3), name: 'Invited only room' }, standing: 'invited' },
];
jest.mock('./use-room', () => ({
  ...jest.requireActual<object>('./use-room'),
  useRoom: () => ({ controller: mockRoom.current.controller, state: mockRoom.current.state }),
  useRoomChannels: () => mockRoom.current.channels,
  useRoomMembers: () => mockRoom.current.members,
  useRoomList: () => ({ items: mockRooms, loading: false, failed: false, retry: jest.fn() }),
  useRoomSky: () => ({ controller: {}, state: { phase: 'loading', view: undefined, working: false } }),
  useRoomTopics: () => undefined,
}));

const wrap = (desktop: boolean) =>
  render(
    <DisplayProvider value={{ width: desktop ? 1440 : 390, textScale: 1, reducedMotion: true }}>
      <RoomWorkspace roomId={id(1)} desktop={desktop}>
        <></>
      </RoomWorkspace>
    </DisplayProvider>,
  );

beforeEach(() => {
  mockPush.mockClear();
  mockReplace.mockClear();
  mockNavigate.mockClear();
  mockPath.current = `/rooms/${id(1)}`;
  mockPath.discussionId = undefined;
  mockAccount.current = { status: 'signed_in', scope: {} };
  mockRoom.current = workspaceValue();
});

describe('a room at desktop width (V6_D01)', () => {
  it('shows three panes: your rooms over the channel list, the channel, and the people', async () => {
    await wrap(true);
    expect(screen.getByTestId('room-workspace')).toBeOnTheScreen();
    const yours = screen.getByTestId('your-rooms');
    expect(within(yours).getByText('Your rooms')).toBeOnTheScreen();
    // The rooms the person is in, each with what kind it is; an invitation is for Talk and is not here.
    expect(within(yours).getByText('Space room')).toBeOnTheScreen();
    expect(within(yours).getByText('Sunday physics gang')).toBeOnTheScreen();
    expect(within(yours).getByText('private')).toBeOnTheScreen();
    expect(within(yours).queryByText('Invited only room')).toBeNull();
    expect(screen.getByLabelText('Space room: channels and threads')).toBeOnTheScreen();
    const people = screen.getByLabelText('People');
    expect(within(people).getByRole('header', { name: 'Here now · 2' })).toBeOnTheScreen();
    expect(within(people).getByRole('header', { name: 'Not here now · 2' })).toBeOnTheScreen();
    expect(within(people).getByText('here 2 days ago')).toBeOnTheScreen();
  });

  it('marks the room and the channel the person is in, and moves between rooms and channels', async () => {
    mockPath.current = `/rooms/${id(1)}/feed`;
    await wrap(true);
    expect(screen.getByTestId(`your-room-${id(1)}`)).toHaveProp('aria-current', 'page');
    await fireEvent.press(screen.getByTestId(`your-room-${id(2)}`));
    expect(mockNavigate).toHaveBeenCalledWith(`/rooms/${id(2)}`);
    await fireEvent.press(screen.getByTestId(`channel-row-${id(5)}`));
    expect(mockReplace).toHaveBeenCalledWith(`/rooms/${id(1)}`);
    await fireEvent.press(screen.getByTestId(`channel-row-${id(30)}`));
    expect(mockPush).toHaveBeenCalledWith(`/rooms/${id(1)}/t/${id(30)}`);
  });

  it('marks a thread that is open in the centre', async () => {
    mockPath.discussionId = id(30);
    await wrap(true);
    expect(screen.getByTestId(`channel-row-${id(30)}`)).toHaveProp('aria-current', 'page');
    expect(screen.getByTestId(`channel-row-${id(5)}`)).not.toHaveProp('aria-current', 'page');
  });

  it('shows dots in the list on the left, the same as on a phone', async () => {
    await wrap(true);
    expect(screen.getAllByRole('img', { name: 'new' })).toHaveLength(2);
  });

  it('shows the preview alone to someone who is not a member', async () => {
    mockRoom.current = workspaceValue({
      channels: channelsState(),
      members: membersState(),
    });
    mockRoom.current = {
      ...mockRoom.current,
      state: roomState({ phase: 'preview', view: { ...member(), status: 'preview' } as never }),
    };
    await wrap(true);
    expect(screen.queryByTestId('room-workspace')).toBeNull();
  });
});

describe('a room on a phone', () => {
  it('draws no panes: the list and the people are the sheets of the room’s own screen', async () => {
    await wrap(false);
    expect(screen.queryByTestId('room-workspace')).toBeNull();
    expect(screen.queryByLabelText('Your rooms')).toBeNull();
  });
});
