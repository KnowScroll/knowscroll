import type * as React from 'react';
import { fireEvent, render, screen, waitFor, within } from '@testing-library/react-native';
import { PRIVATE_ROOM_LOOKS, type AccountScope, type RoomController } from '@knowscroll/client-core';
import { DisplayProvider } from '@knowscroll/ui';
import { id, membersHandle, person, privateMember, privateMembers, roomState, type Member } from './room-fixtures';
import { RoomMenu } from './room-menu';

jest.mock('expo-router', () => ({
  useRouter: () => ({ navigate: jest.fn(), push: jest.fn(), replace: jest.fn(), canGoBack: () => false }),
  useIsFocused: () => true,
}));
jest.mock('./use-room', () => ({
  ...jest.requireActual<object>('./use-room'),
  useRoomTopics: () => undefined,
}));
jest.mock('../../platform/command-id', () => ({
  newCommandId: () => jest.requireActual<{ randomUUID: () => string }>('node:crypto').randomUUID(),
}));

/** A scope whose friends are Ravi, Asha (both in the room) and Omar and Lena (not), and whose server answers nothing else. */
const scope = {
  active: true,
  api: {
    conversations: { inbox: () => Promise.resolve({ status: 'ready', items: [] }) },
    friendPages: {
      friends: () =>
        Promise.resolve({
          items: [
            { state: 'friends', peer: person(10, 'Ravi') },
            { state: 'friends', peer: person(11, 'Asha') },
            { state: 'friends', peer: person(12, 'Omar') },
            { state: 'friends', peer: person(13, 'Lena') },
          ],
          next: undefined,
        }),
    },
  },
} as unknown as AccountScope;

const controller = () => {
  const done = () => jest.fn().mockResolvedValue(true);
  return {
    leave: jest.fn(),
    moderate: jest.fn(),
    startDiscussion: jest.fn(),
    setPreferences: jest.fn(),
    invite: done(),
    rename: done(),
    setLook: done(),
    setInvitesOpen: done(),
    removeMember: done(),
  } as unknown as RoomController &
    Record<'invite' | 'rename' | 'setLook' | 'setInvitesOpen' | 'removeMember' | 'leave', jest.Mock>;
};
const wrap = (node: React.ReactNode) =>
  render(<DisplayProvider value={{ width: 390, textScale: 1, reducedMotion: true }}>{node}</DisplayProvider>);
const open = async (view: Member, c = controller(), as: 'maker' | 'member' = 'maker') => {
  const members = membersHandle(privateMembers(as));
  await wrap(
    <RoomMenu
      scope={scope}
      view={view}
      controller={c}
      state={roomState()}
      members={members}
      visible
      onClose={jest.fn()}
    />,
  );
  return { c, members };
};

describe('a private room’s menu for its maker (V6_P12)', () => {
  it('says whose room it is and lists Invite friends, Members, Name and look, Pins, Notifications and Leave, and no AI, sky or about row', async () => {
    await open(privateMember('maker'));
    expect(screen.getByText('Private · 3 members · you made it')).toBeOnTheScreen();
    for (const testID of ['menu-invite', 'menu-members', 'menu-name-look', 'menu-pins', 'menu-notify', 'leave-room'])
      expect(screen.getByTestId(testID)).toBeOnTheScreen();
    expect(screen.getByTestId('menu-members')).toHaveTextContent(/^Members.*3$/);
    for (const gone of ['menu-ai', 'menu-about', 'menu-sky', 'menu-moderation', 'menu-delete'])
      expect(screen.queryByTestId(gone)).toBeNull();
    expect(screen.queryByText(/Invite-only/)).toBeNull();
  });

  it('has no Delete room row until the server can delete a room', async () => {
    await open(privateMember('maker'));
    expect(screen.queryByText('Delete room')).toBeNull();
  });
});

describe('a private room’s menu for another member', () => {
  it('says who made the room and has no Name and look row', async () => {
    await open(privateMember('member'), controller(), 'member');
    expect(screen.getByText('Private · 3 members · made by Mira')).toBeOnTheScreen();
    for (const testID of ['menu-invite', 'menu-members', 'menu-pins', 'menu-notify', 'leave-room'])
      expect(screen.getByTestId(testID)).toBeOnTheScreen();
    expect(screen.queryByTestId('menu-name-look')).toBeNull();
    expect(screen.getByTestId('menu-members')).toHaveTextContent(/^Members.*3$/);
  });

  it('has Invite friends only while the maker has invitations on', async () => {
    await open(privateMember('member', { invitesOpen: false }), controller(), 'member');
    expect(screen.queryByTestId('menu-invite')).toBeNull();
    expect(screen.getByTestId('menu-members')).toBeOnTheScreen();
  });
});

describe('Invite friends', () => {
  it('lists friends who are not in the room, marks those who are, and invites the ones ticked', async () => {
    const { c } = await open(privateMember('maker'));
    await fireEvent.press(screen.getByTestId('menu-invite'));
    const friends = await screen.findAllByRole('checkbox');
    expect(friends.map((box) => String(box.props.accessibilityLabel))).toEqual([
      'Ravi, In the room',
      'Asha, In the room',
      'Omar',
      'Lena',
    ]);
    expect(screen.getByRole('checkbox', { name: 'Ravi, In the room' })).toBeDisabled();
    await fireEvent.press(screen.getByRole('checkbox', { name: 'Omar' }));
    await fireEvent.press(screen.getByRole('checkbox', { name: 'Lena' }));
    await fireEvent.press(screen.getByRole('button', { name: 'Invite 2 friends' }));
    await waitFor(() => expect(c.invite).toHaveBeenCalledTimes(2));
    expect(c.invite.mock.calls.map(([personId]) => String(personId))).toEqual([id(12), id(13)]);
    expect(await screen.findByRole('checkbox', { name: 'Omar, Invited' })).toBeOnTheScreen();
    expect(screen.queryByRole('button', { name: /^Invite \d/ })).toBeNull();
  });

  it('says so when an invitation did not go, and lets the person try that friend again', async () => {
    const c = controller();
    c.invite.mockResolvedValueOnce(false);
    await open(privateMember('maker'), c);
    await fireEvent.press(screen.getByTestId('menu-invite'));
    await fireEvent.press(await screen.findByRole('checkbox', { name: 'Omar' }));
    await fireEvent.press(screen.getByRole('button', { name: 'Invite 1 friend' }));
    expect(await screen.findByText(/Couldn’t invite Omar/)).toBeOnTheScreen();
    // The room refuses for every reason with one word, so the words say no more than that.
    expect(screen.getByText(/They may already be in the room, or invites are off\./)).toBeOnTheScreen();
    expect(screen.queryByText(/friend any more/)).toBeNull();
    expect(screen.getByRole('checkbox', { name: 'Omar' })).toBeEnabled();
  });

  it('gives the maker, and only the maker, the switch for whether anyone in the room can invite', async () => {
    const { c } = await open(privateMember('maker'));
    await fireEvent.press(screen.getByTestId('menu-invite'));
    const toggle = await screen.findByRole('switch', { name: 'Anyone in the room can invite' });
    expect(toggle).toBeChecked();
    await fireEvent.press(toggle);
    expect(c.setInvitesOpen).toHaveBeenCalledWith(false);
    await screen.unmount();
    await open(privateMember('member'), controller(), 'member');
    await fireEvent.press(screen.getByTestId('menu-invite'));
    await screen.findAllByRole('checkbox');
    expect(screen.queryByRole('switch', { name: 'Anyone in the room can invite' })).toBeNull();
  });
});

describe('Pins', () => {
  const pinnedTopic = {
    discussionId: id(60),
    kind: 'topic' as const,
    title: 'Where to eat',
    pinned: true,
    lastActivityAt: '2026-12-12T08:00:00.000Z',
    replyCount: 0,
  };

  it('says the maker pinned it, and who can pin when nothing is', async () => {
    await open(privateMember('member', { discussions: [pinnedTopic] }), controller(), 'member');
    await fireEvent.press(screen.getByTestId('menu-pins'));
    expect(screen.getByText('Pinned by the maker')).toBeOnTheScreen();
    expect(screen.queryByText(/moderator/)).toBeNull();
    await screen.unmount();
    await open(privateMember('maker'));
    await fireEvent.press(screen.getByTestId('menu-pins'));
    expect(screen.getByText('The maker can pin a discussion to the top of the room.')).toBeOnTheScreen();
  });
});

describe('Leave room', () => {
  it('leaves at once while other people are in the room', async () => {
    const { c } = await open(privateMember('member'), controller(), 'member');
    await fireEvent.press(screen.getByTestId('leave-room'));
    expect(c.leave).toHaveBeenCalledTimes(1);
    expect(screen.queryByText(/last one here/)).toBeNull();
  });

  it('asks first when the person is the last one, because leaving deletes the room', async () => {
    const { c } = await open(privateMember('maker', { memberTotal: 1 }));
    await fireEvent.press(screen.getByTestId('leave-room'));
    expect(c.leave).not.toHaveBeenCalled();
    expect(screen.getByText('You’re the last one here. Leaving deletes the room and its messages.')).toBeOnTheScreen();
    await fireEvent.press(screen.getByRole('button', { name: 'Stay' }));
    expect(c.leave).not.toHaveBeenCalled();
    expect(screen.getByTestId('leave-room')).toBeOnTheScreen();
    await fireEvent.press(screen.getByTestId('leave-room'));
    await fireEvent.press(screen.getByRole('button', { name: 'Delete the room' }));
    expect(c.leave).toHaveBeenCalledTimes(1);
  });
});

describe('Members', () => {
  it('lists everyone, and lets the maker remove another person after a confirm', async () => {
    const { c, members } = await open(privateMember('maker'));
    await fireEvent.press(screen.getByTestId('menu-members'));
    const list = screen.getByTestId('members-list');
    expect(screen.getAllByTestId(/^member-row-/)).toHaveLength(3);
    expect(within(list).getByText('Mira (you)')).toBeOnTheScreen();
    // The maker cannot remove themselves.
    expect(screen.queryByRole('button', { name: 'Remove Mira' })).toBeNull();
    await fireEvent.press(screen.getByRole('button', { name: 'Remove Ravi' }));
    expect(screen.getByText(/Remove Ravi from the room\?/)).toBeOnTheScreen();
    expect(c.removeMember).not.toHaveBeenCalled();
    await fireEvent.press(screen.getByRole('button', { name: 'Keep Ravi' }));
    expect(screen.queryByText(/Remove Ravi from the room\?/)).toBeNull();
    await fireEvent.press(screen.getByRole('button', { name: 'Remove Ravi' }));
    await fireEvent.press(screen.getByRole('button', { name: 'Yes, remove Ravi' }));
    await waitFor(() => expect(c.removeMember).toHaveBeenCalledWith(id(10)));
    // The people are read again, so the removed person goes from the list.
    await waitFor(() => expect(members.controller.load).toHaveBeenCalled());
  });

  it('shows another member the same list with no Remove', async () => {
    await open(privateMember('member'), controller(), 'member');
    await fireEvent.press(screen.getByTestId('menu-members'));
    const list = screen.getByTestId('members-list');
    expect(screen.getAllByTestId(/^member-row-/)).toHaveLength(3);
    expect(within(list).getByText('Ravi (you)')).toBeOnTheScreen();
    expect(within(list).getByText('Maker')).toBeOnTheScreen();
    expect(screen.queryByRole('button', { name: /^Remove/ })).toBeNull();
  });
});

describe('Name and look', () => {
  it('renames the room, trimmed, and goes back to the menu', async () => {
    const { c } = await open(privateMember('maker'));
    await fireEvent.press(screen.getByTestId('menu-name-look'));
    const field = screen.getByLabelText('Name');
    expect(field.props.value).toBe('Sunday physics gang');
    const save = screen.getByRole('button', { name: 'Save name' });
    expect(save).toBeDisabled();
    await fireEvent.changeText(field, '   ');
    expect(screen.getByRole('button', { name: 'Save name' })).toBeDisabled();
    await fireEvent.changeText(field, '  Quiz night ');
    await fireEvent.press(screen.getByRole('button', { name: 'Save name' }));
    await waitFor(() => expect(c.rename).toHaveBeenCalledWith('Quiz night'));
    expect(await screen.findByTestId('menu-members')).toBeOnTheScreen();
  });

  it('marks the look the room wears and changes it at once', async () => {
    const { c } = await open(privateMember('maker'));
    await fireEvent.press(screen.getByTestId('menu-name-look'));
    expect(screen.getByRole('radio', { name: 'Lilac planet' })).toBeChecked();
    await fireEvent.press(screen.getByRole('radio', { name: 'Gold sun' }));
    expect(c.setLook).toHaveBeenCalledWith(PRIVATE_ROOM_LOOKS[1]!.kit);
  });
});
