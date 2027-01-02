import type * as React from 'react';
import type * as ReactNative from 'react-native';
import { fireEvent, render, screen } from '@testing-library/react-native';
import { setStatusBarStyle } from 'expo-status-bar';
import type { RoomController, RoomState } from '@knowscroll/client-core';
import type { RoomView } from '@knowscroll/contracts';
import { DisplayProvider } from '@knowscroll/ui';
import { PreviewBody, RoomScreen } from './room-screen';
import { RoomRow, roomRowSubtitle } from './room-row';
import { member, privateRoom, roomState as memberState, workspaceValue } from './room-fixtures';

const mockPush = jest.fn();
jest.mock('expo-status-bar', () => ({ setStatusBarStyle: jest.fn() }));
jest.mock('expo-router', () => {
  const { useEffect } = jest.requireActual<typeof React>('react');
  return {
    useRouter: () => ({ navigate: jest.fn(), push: mockPush, replace: jest.fn(), canGoBack: () => false }),
    useFocusEffect: (effect: () => void | (() => void)) => useEffect(effect, [effect]),
    useIsFocused: () => true,
  };
});
jest.mock('react-native-safe-area-context', () => ({
  useSafeAreaInsets: () => ({ top: 0, bottom: 0, left: 0, right: 0 }),
}));
const mockAccount = { current: { status: 'signed_in', scope: {} } as { status: string; scope?: object } };
jest.mock('../../providers/account-scope', () => ({
  useAccountScope: () => ({ state: mockAccount.current, manager: { refresh: jest.fn() } }),
}));
const mockRoom = { current: undefined as ReturnType<typeof workspaceValue> | undefined };
jest.mock('./use-room', () => ({
  ...jest.requireActual<object>('./use-room'),
  useRoom: () => ({ controller: mockRoom.current!.controller, state: mockRoom.current!.state }),
  useRoomChannels: () => mockRoom.current!.channels,
  useRoomMembers: () => mockRoom.current!.members,
}));
// The member's screen is tested in member-room.test.tsx; here it only says which channel it was asked to open.
jest.mock('./member-room', () => ({
  MemberRoom: ({ channel }: { channel: { kind: string } }) => {
    const { Text } = jest.requireActual<typeof ReactNative>('react-native');
    return <Text testID="member-room">{channel.kind}</Text>;
  },
}));

const id = (n: number) => `0199d000-0000-7000-8000-${n.toString(16).padStart(12, '0')}`;
const room = {
  roomId: id(1),
  name: 'Machine learning room',
  description: 'How computers learn patterns from data.',
  topic: { kind: 'system' as const, id: 'machine-learning', label: 'Machine learning' },
  kind: 'engine' as const,
  status: 'open' as const,
};
const inhabitants = [
  {
    residentId: 'r1',
    role: 'explainer' as const,
    colour: 'sun' as const,
    name: 'Nova',
    label: 'AI · Explainer',
    blurb: 'Answers when asked',
  },
  {
    residentId: 'r2',
    role: 'skeptic' as const,
    colour: 'lilac' as const,
    name: 'Halley',
    label: 'AI · Skeptic',
    blurb: 'Pushes back on claims',
  },
];
type Preview = Extract<RoomView, { status: 'preview' }>;
const preview = (patch: Partial<Preview> = {}): Preview => ({
  version: 'rooms.v1',
  readId: id(9),
  scope: { accountId: id(2), privacyEpoch: 1 },
  status: 'preview',
  room,
  inhabitants,
  invited: false,
  join: { allowed: true },
  ...patch,
});
const roomState = (patch: Partial<RoomState> = {}): RoomState => ({
  phase: 'preview',
  view: undefined,
  offline: false,
  working: false,
  refused: false,
  ...patch,
});
const controller = () =>
  ({
    join: jest.fn(),
  }) as unknown as RoomController & {
    join: jest.Mock;
  };

const wrap = (node: React.ReactNode) =>
  render(<DisplayProvider value={{ width: 390, textScale: 1, reducedMotion: true }}>{node}</DisplayProvider>);

describe('a room preview (R01)', () => {
  it('shows who is here to help, labels the AI inhabitants, counts nobody, and joins on request', async () => {
    const c = controller();
    await wrap(<PreviewBody view={preview()} controller={c} state={roomState()} />);
    expect(screen.getByText('How computers learn patterns from data.')).toBeOnTheScreen();
    expect(screen.getByRole('text', { name: 'AI, Explainer' })).toBeOnTheScreen();
    expect(screen.getByText('AI inhabitants are labelled and never pretend to be people.')).toBeOnTheScreen();
    expect(screen.getByText('Joining doesn’t change your universe.')).toBeOnTheScreen();
    expect(screen.queryByText(/members|online|active/i)).not.toBeOnTheScreen();
    await fireEvent.press(screen.getByRole('button', { name: 'Join room' }));
    expect(c.join).toHaveBeenCalledTimes(1);
  });

  it('tells a person invited to a private room whose it is, and has no helpers to list', async () => {
    const view = preview({
      room: { ...room, name: 'Sunday gang', kind: 'private' },
      inhabitants: [],
      invited: true,
      maker: { kind: 'person', personId: id(30), handle: 'ci.mira', displayName: 'Mira' },
    });
    await wrap(<PreviewBody view={view} controller={controller()} state={roomState()} />);
    expect(
      screen.getByText('Mira made this room. Only people they invite can join, and nobody here is an AI.'),
    ).toBeOnTheScreen();
    expect(screen.queryByText('Who’s here to help')).toBeNull();
    expect(screen.getByRole('button', { name: 'Join room' })).toBeOnTheScreen();
  });

  it.each([
    ['invite_only', 'This room is invite-only. Ask a member.'],
    ['full', 'This room is full'],
    ['profile_needed', 'Choose a name first'],
    ['closed', 'This room is closed'],
    ['removed', 'You’re no longer a member'],
  ] as const)('says plainly why a person cannot join (%s) and offers no Join button', async (reason, title) => {
    await wrap(
      <PreviewBody
        view={preview({ join: { allowed: false, reason } })}
        controller={controller()}
        state={roomState()}
      />,
    );
    expect(screen.getByText(title)).toBeOnTheScreen();
    expect(screen.queryByRole('button', { name: 'Join room' })).not.toBeOnTheScreen();
  });

  it('points an invite-only visitor to a friend, not to a request that goes nowhere', async () => {
    mockPush.mockClear();
    await wrap(
      <PreviewBody
        view={preview({ join: { allowed: false, reason: 'invite_only' } })}
        controller={controller()}
        state={roomState()}
      />,
    );
    await fireEvent.press(screen.getByRole('button', { name: 'Message a friend' }));
    expect(mockPush).toHaveBeenCalledWith('/conversations');
  });
});

describe('a room in Talk', () => {
  it('words a joined room and an invitation without any count or activity, and opens the room', async () => {
    mockPush.mockClear();
    expect(roomRowSubtitle({ room, standing: 'member' })).toBe('How computers learn patterns from data.');
    expect(roomRowSubtitle({ room, standing: 'invited' })).toBe('You’re invited to this room');
    expect(roomRowSubtitle({ room: { ...room, status: 'closed' }, standing: 'member' })).toBe(
      'Closed · How computers learn patterns from data.',
    );
    // A resting engine room is quiet, not closed: nobody stopped it, and a member's message wakes it.
    expect(roomRowSubtitle({ room: { ...room, kind: 'engine', status: 'resting' }, standing: 'member' })).toBe(
      'Resting · How computers learn patterns from data.',
    );
    await wrap(<RoomRow item={{ room, standing: 'invited' }} />);
    expect(screen.getByText('Invited')).toBeOnTheScreen();
    await fireEvent.press(screen.getByTestId(`talk-room-${id(1)}`));
    expect(mockPush).toHaveBeenCalledWith(`/rooms/${id(1)}`);
  });
});

describe('opening a room', () => {
  const open = (patch: Parameters<typeof workspaceValue>[0], channel?: 'general' | 'feed') => {
    mockRoom.current = workspaceValue(patch);
    return wrap(<RoomScreen roomId={id(1)} {...(channel === undefined ? {} : { channel })} />);
  };

  beforeEach(() => {
    mockAccount.current = { status: 'signed_in', scope: {} };
  });

  it('lands a member in # general, and /rooms/<id>/feed in the Feed channel', async () => {
    await open({ view: member() });
    expect(screen.getByTestId('member-room')).toHaveTextContent('general');
    await open({ view: member() }, 'feed');
    expect(screen.getByTestId('member-room')).toHaveTextContent('feed');
  });

  it('shows the preview to someone who is not a member, and joins on request', async () => {
    const join = jest.fn();
    await open({ view: preview() as never, state: { phase: 'preview' }, controller: { join } });
    expect(screen.queryByTestId('member-room')).toBeNull();
    await fireEvent.press(screen.getByRole('button', { name: 'Join room' }));
    expect(join).toHaveBeenCalledTimes(1);
  });

  it('sets the phone’s clock by the colour of the room’s band', async () => {
    const paper = { kit: { ...privateRoom.identity.kit, palette: { ground: 'paper', accent: 'rust', ink: 'soot' } } };
    await open({
      view: preview({ room: { ...room, identity: paper } as never }) as never,
      state: { phase: 'preview' },
    });
    expect(setStatusBarStyle).toHaveBeenLastCalledWith('dark');
    await open({ view: preview({ room: privateRoom }) as never, state: { phase: 'preview' } });
    expect(setStatusBarStyle).toHaveBeenLastCalledWith('light');
  });

  it('says plainly that a room is not available, or cannot be reached', async () => {
    mockRoom.current = { ...workspaceValue(), state: memberState({ phase: 'unavailable', view: undefined }) };
    await wrap(<RoomScreen roomId={id(1)} />);
    expect(screen.getByText('This room isn’t available')).toBeOnTheScreen();
    mockRoom.current = { ...workspaceValue(), state: memberState({ phase: 'failed', view: undefined }) };
    await wrap(<RoomScreen roomId={id(1)} />);
    expect(screen.getByText('Can’t open this room')).toBeOnTheScreen();
  });

  it('never asks the API for an address that is not a room', async () => {
    await open({ view: member() });
    await wrap(<RoomScreen roomId="not-a-room" />);
    expect(screen.getByText('Check the address and try again.')).toBeOnTheScreen();
  });

  it('asks a signed-out person to sign in', async () => {
    mockAccount.current = { status: 'signed_out' };
    await wrap(<RoomScreen roomId={id(1)} />);
    expect(screen.getByText('Sign in to see this room')).toBeOnTheScreen();
  });
});
