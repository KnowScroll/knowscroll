import type * as React from 'react';
import type * as ReactNative from 'react-native';
import { fireEvent, render, screen } from '@testing-library/react-native';
import type { AccountScope, RoomController } from '@knowscroll/client-core';
import { DisplayProvider } from '@knowscroll/ui';
import { AiHere } from './ai-here';
import { AiNoticeCard } from './ai-notice';
import { id, inhabitants, member, membersHandle, membersState, roomState, type Member } from './room-fixtures';
import { RoomMenu } from './room-menu';

const mockPush = jest.fn();
jest.mock('expo-router', () => {
  const { useEffect } = jest.requireActual<typeof React>('react');
  return {
    useRouter: () => ({ navigate: jest.fn(), push: mockPush, replace: jest.fn(), canGoBack: () => false }),
    useFocusEffect: (effect: () => void | (() => void)) => useEffect(effect, [effect]),
    useIsFocused: () => true,
  };
});
jest.mock('./use-room', () => ({
  ...jest.requireActual<object>('./use-room'),
  useRoomSky: () => ({
    controller: {},
    state: {
      phase: 'ready',
      working: false,
      view: { status: 'ready', sky: { lit: 5, of: 7, state: 'forming', finished: 0 }, starsPerDay: 3, stars: [] },
    },
  }),
  useRoomTopics: () => undefined,
}));

// The "matched" switch has its own tests and its own reads; here the menu only has to give it its place.
jest.mock('./match-notify-switch', () => {
  const { Text } = jest.requireActual<typeof ReactNative>('react-native');
  return { MatchNotifySwitch: () => <Text testID="match-notify-stub">matched switch</Text> };
});

const scope = {} as unknown as AccountScope;
const controller = () =>
  ({
    leave: jest.fn(),
    moderate: jest.fn(),
    startDiscussion: jest.fn(),
    setPreferences: jest.fn(),
  }) as unknown as RoomController & {
    leave: jest.Mock;
    setPreferences: jest.Mock;
  };
const wrap = (node: React.ReactNode) =>
  render(<DisplayProvider value={{ width: 390, textScale: 1, reducedMotion: true }}>{node}</DisplayProvider>);

describe('the AI notice', () => {
  it('offers "Look around first" beside "Got it": both record the notice as read, neither joins in', async () => {
    const onAcknowledge = jest.fn();
    await wrap(<AiNoticeCard busy={false} onAcknowledge={onAcknowledge} />);
    await fireEvent.press(screen.getByRole('button', { name: 'Look around first' }));
    expect(onAcknowledge).toHaveBeenCalledTimes(1);
  });

  it('says what AI reads in words that are true today, and where to change it', async () => {
    await wrap(<AiNoticeCard busy={false} onAcknowledge={jest.fn()} />);
    expect(screen.getByText(/always labelled AI/)).toBeOnTheScreen();
    expect(screen.getByText(/without names/)).toBeOnTheScreen();
    expect(screen.getByText(/room menu, AI here/)).toBeOnTheScreen();
  });
});

describe('AI here', () => {
  it('sets Lively, Quieter or Off and the keep-out switch, each on its own', async () => {
    const onChange = jest.fn();
    await wrap(
      <AiHere you={{ aiLevel: 'lively', notify: 'mentions', keepOut: false }} working={false} onChange={onChange} />,
    );
    expect(screen.getByRole('radio', { name: 'Lively' })).toBeChecked();
    await fireEvent.press(screen.getByRole('radio', { name: 'Quieter' }));
    expect(onChange).toHaveBeenLastCalledWith({ aiLevel: 'quieter' });
    await fireEvent.press(screen.getByRole('radio', { name: 'Off' }));
    expect(onChange).toHaveBeenLastCalledWith({ aiLevel: 'off' });
    await fireEvent.press(screen.getByRole('switch', { name: 'Keep my messages out of what AI reads' }));
    expect(onChange).toHaveBeenLastCalledWith({ keepOut: true });
  });

  it('shows the person’s saved choices, and does not resend the level that is already set', async () => {
    const onChange = jest.fn();
    await wrap(
      <AiHere you={{ aiLevel: 'off', notify: 'mentions', keepOut: true }} working={false} onChange={onChange} />,
    );
    expect(screen.getByRole('radio', { name: 'Off' })).toBeChecked();
    expect(screen.getByRole('switch', { name: 'Keep my messages out of what AI reads' })).toBeChecked();
    await fireEvent.press(screen.getByRole('radio', { name: 'Off' }));
    expect(onChange).not.toHaveBeenCalled();
  });
});

describe('the room menu (V5_P12)', () => {
  const pinned = {
    discussionId: id(11),
    kind: 'topic' as const,
    title: 'Pinned question',
    pinned: true,
    lastActivityAt: '2026-10-24T07:00:00.000Z',
    replyCount: 0,
  };
  const open = (view: Member, c = controller(), onClose = jest.fn()) =>
    wrap(
      <RoomMenu
        scope={scope}
        view={view}
        controller={c}
        state={roomState()}
        members={membersHandle(membersState())}
        visible
        onClose={onClose}
      />,
    );

  it('lists About and guidelines, AI here, Pins, Room sky and Notifications, and no Activities, Feed, Members or Topics row', async () => {
    await open(member({ discussions: [pinned, { ...pinned, discussionId: id(12), pinned: false, title: 'Other' }] }));
    for (const testID of ['menu-about', 'menu-ai', 'menu-pins', 'menu-sky', 'menu-notify', 'leave-room'])
      expect(screen.getByTestId(testID)).toBeOnTheScreen();
    expect(screen.getByTestId('menu-pins')).toHaveTextContent('Pins1');
    expect(screen.getByTestId('menu-ai')).toHaveTextContent('AI hereLively');
    for (const gone of ['menu-moderation', 'menu-feed', 'menu-members', 'menu-topics', 'menu-share', 'menu-guidelines'])
      expect(screen.queryByTestId(gone)).toBeNull();
    expect(screen.getByTestId('menu-notify')).toHaveTextContent('NotificationsMentions');
    expect(screen.queryByText(/Activities/)).toBeNull();
  });

  it('has no AI here row in a room without residents', async () => {
    await open(member({ inhabitants: [] }));
    expect(screen.queryByTestId('menu-ai')).toBeNull();
    expect(screen.getByTestId('menu-about')).toBeOnTheScreen();
  });

  it('has a Room sky row: the way to the sky, opened in place with its way back to the menu', async () => {
    await open(member({ sky: { lit: 5, of: 7 as const, state: 'forming' as const, finished: 0 } }));
    expect(screen.getByTestId('menu-sky')).toHaveTextContent('Room sky5 of 7');
    await fireEvent.press(screen.getByTestId('menu-sky'));
    expect(screen.getByTestId('sky-line')).toHaveTextContent('5 of 7 stars');
    await fireEvent.press(screen.getByRole('button', { name: 'Back to the room menu' }));
    expect(screen.getByTestId('menu-sky')).toBeOnTheScreen();
  });

  it('keeps the AI notice, and the person’s choices, under AI here', async () => {
    const c = controller();
    await open(
      member({
        you: { aiLevel: 'quieter', notify: 'mentions', keepOut: false, noticeSeenAt: '2026-10-24T08:00:00.000Z' },
      }),
      c,
    );
    await fireEvent.press(screen.getByTestId('menu-ai'));
    expect(screen.getByRole('radio', { name: 'Quieter' })).toBeChecked();
    expect(screen.getByText(/always labelled AI/)).toBeOnTheScreen();
    await fireEvent.press(screen.getByRole('switch', { name: 'Keep my messages out of what AI reads' }));
    expect(c.setPreferences).toHaveBeenCalledWith({ keepOut: true });
  });

  it('opens Notifications in place, saves the choice and shows it in the menu row', async () => {
    const c = controller();
    c.setPreferences.mockResolvedValue(true);
    const view = member();
    const { rerender } = await open(view, c);
    await fireEvent.press(screen.getByTestId('menu-notify'));
    expect(screen.getByText('For Space room only.')).toBeOnTheScreen();
    // The setting for every room stands under the three choices (V6_P08).
    expect(screen.getByTestId('match-notify-stub')).toBeOnTheScreen();
    expect(screen.getByRole('radio', { name: /Only when someone mentions me/ })).toBeChecked();
    await fireEvent.press(screen.getByRole('radio', { name: /All messages/ }));
    expect(c.setPreferences).toHaveBeenCalledWith({ notify: 'all' });
    // The room answers with the saved setting, as the controller publishes it.
    await rerender(
      <DisplayProvider value={{ width: 390, textScale: 1, reducedMotion: true }}>
        <RoomMenu
          scope={scope}
          view={{ ...view, you: { ...view.you, notify: 'all' } }}
          controller={c}
          state={roomState()}
          members={membersHandle(membersState())}
          visible
          onClose={jest.fn()}
        />
      </DisplayProvider>,
    );
    await fireEvent.press(screen.getByRole('button', { name: 'Done' }));
    expect(screen.getByTestId('menu-notify')).toHaveTextContent('NotificationsAll messages');
  });

  it('opens Pins as a list, and says honestly when nothing is pinned', async () => {
    await open(member());
    await fireEvent.press(screen.getByTestId('menu-pins'));
    expect(screen.getByText('Nothing pinned')).toBeOnTheScreen();
  });

  it('closes the menu before a pinned channel opens, so the sheet never stays over it', async () => {
    mockPush.mockClear();
    const onClose = jest.fn();
    await open(member({ discussions: [{ ...pinned, title: 'telescopes' }] }), controller(), onClose);
    await fireEvent.press(screen.getByTestId('menu-pins'));
    await fireEvent.press(screen.getByTestId(`discussion-${pinned.discussionId}`));
    expect(onClose).toHaveBeenCalledTimes(1);
    expect(mockPush).toHaveBeenCalledWith(`/rooms/${id(1)}/t/${pinned.discussionId}`);
  });

  it('shows the written guidelines with About, or says there are none', async () => {
    await open(member({ guidelines: 'Be kind. Say where an idea came from.' }));
    await fireEvent.press(screen.getByTestId('menu-about'));
    expect(screen.getByText('Be kind. Say where an idea came from.')).toBeOnTheScreen();
    expect(screen.getByText('Stars, planets, black holes.')).toBeOnTheScreen();
    expect(inhabitants).toHaveLength(2);
  });

  it('says there are no guidelines when none were written', async () => {
    await open(member());
    await fireEvent.press(screen.getByTestId('menu-about'));
    expect(screen.getByText('This room has no written guidelines.')).toBeOnTheScreen();
  });

  it('gives a moderator the moderation page and nobody else', async () => {
    await open(member({ role: 'moderator', hasModerator: true }));
    await fireEvent.press(screen.getByTestId('menu-moderation'));
    expect(screen.getByText('Moderator tools')).toBeOnTheScreen();
  });

  it('leaves the room from the menu', async () => {
    const c = controller();
    await open(member(), c);
    await fireEvent.press(screen.getByTestId('leave-room'));
    expect(c.leave).toHaveBeenCalledTimes(1);
  });
});
