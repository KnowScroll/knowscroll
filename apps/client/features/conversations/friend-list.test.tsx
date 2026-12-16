import { fireEvent, render, screen } from '@testing-library/react-native';
import { id } from '@knowscroll/client-core/talk-fixture';
import { DisplayProvider } from '@knowscroll/ui';
import { FriendList, type FriendListProps } from './friend-list';

const friend = (n: number, displayName: string) => ({
  person: { kind: 'person' as const, personId: id(n), handle: displayName.split(' ')[0]!.toLowerCase(), displayName },
  conversation: undefined,
  pairRevision: 1,
});
const ravi = friend(1, 'Ravi Menon');
const asha = friend(2, 'Asha Rao');

async function draw(props: Partial<FriendListProps> = {}) {
  const spies = { onPick: jest.fn(), onInvite: jest.fn(), again: jest.fn() };
  await render(
    <DisplayProvider value={{ width: 390, textScale: 1, reducedMotion: true }}>
      <FriendList
        friends={{ status: 'ready', items: [ravi, asha], again: spies.again }}
        onPick={spies.onPick}
        onInvite={spies.onInvite}
        {...props}
      />
    </DisplayProvider>,
  );
  return spies;
}

describe('the list of friends', () => {
  it('gives the friend who was pressed', async () => {
    const { onPick } = await draw();
    await fireEvent.press(screen.getByRole('button', { name: 'Asha Rao, @asha' }));
    expect(onPick).toHaveBeenCalledWith(asha);
  });

  it('finds one by name or handle, and says when there is none', async () => {
    await draw();
    const search = screen.getByLabelText('Search your friends');
    await fireEvent.changeText(search, ' RAVI ');
    expect(screen.getByRole('button', { name: 'Ravi Menon, @ravi' })).toBeOnTheScreen();
    expect(screen.queryByRole('button', { name: 'Asha Rao, @asha' })).toBeNull();
    await fireEvent.changeText(search, 'zoe');
    expect(screen.getByText('No friend called “zoe”.')).toBeOnTheScreen();
  });

  it('marks the picked ones, and stops at the most a thread can have', async () => {
    const { onPick } = await draw({ picked: [ravi.person.personId], most: 1 });
    expect(screen.getByRole('checkbox', { name: 'Ravi Menon, @ravi' })).toBeChecked();
    expect(screen.getByRole('checkbox', { name: 'Asha Rao, @asha' })).toBeDisabled();
    await fireEvent.press(screen.getByRole('checkbox', { name: 'Ravi Menon, @ravi' }));
    expect(onPick).toHaveBeenCalledWith(ravi);
  });

  it('leads to inviting a friend when there is none yet', async () => {
    const { onInvite } = await draw({ friends: { status: 'ready', items: [], again: jest.fn() } });
    expect(screen.getByText('You don’t have any friends here yet.')).toBeOnTheScreen();
    expect(screen.queryByLabelText('Search your friends')).toBeNull();
    await fireEvent.press(screen.getByRole('button', { name: 'Invite a friend' }));
    expect(onInvite).toHaveBeenCalled();
  });

  it('says when they did not load, and tries again', async () => {
    const again = jest.fn();
    await draw({ friends: { status: 'failed', items: [], again } });
    expect(screen.getByText('Can’t load your friends right now.')).toBeOnTheScreen();
    await fireEvent.press(screen.getByRole('button', { name: 'Try again' }));
    expect(again).toHaveBeenCalled();
  });
});
