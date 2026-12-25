import { act, fireEvent, render, screen, waitFor } from '@testing-library/react-native';
import type { InviteOutcome } from '@knowscroll/client-core';
import type { ThreadParticipant } from '@knowscroll/contracts';
import { DisplayProvider } from '@knowscroll/ui';
import type { FriendsRead } from '../conversations/use-friends';
import { InviteSheet, type InviteSheetProps } from './invite-sheet';
import { asha, devi, inIt, kenji, meera, ravi } from './thread-test-people';

const friend = (person: typeof asha) => ({ person, conversation: undefined, pairRevision: 1 });
const friends: FriendsRead = { status: 'ready', items: [friend(meera), friend(kenji), friend(devi)], again: jest.fn() };
const here: readonly ThreadParticipant[] = [
  inIt(asha, { role: 'starter' }),
  inIt(ravi),
  inIt(meera),
  inIt(devi, { joined: false }),
];

function draw(over: Partial<InviteSheetProps> = {}) {
  const did = {
    onInvite: jest.fn((_: string): Promise<InviteOutcome> => Promise.resolve('invited')),
    onInvited: jest.fn(),
    onNoFriends: jest.fn(),
    onClose: jest.fn(),
  };
  const props = { visible: true, title: 'Moon & tides', friends, participants: here, ...did, ...over };
  const view = (more: Partial<InviteSheetProps> = {}) => (
    <DisplayProvider value={{ width: 390, textScale: 1, reducedMotion: true }}>
      <InviteSheet {...props} {...more} />
    </DisplayProvider>
  );
  return { did, view };
}

describe('inviting a friend into a thread (D-510)', () => {
  it('says first that they can read everything already said', async () => {
    await render(draw().view());
    expect(screen.getByRole('header', { name: 'Invite to Moon & tides' })).toBeOnTheScreen();
    expect(screen.getByTestId('reads-everything')).toHaveTextContent(
      'They can read everything already said here. Every message and every moment shared since the thread began.',
    );
  });

  it('offers the friends who are not in it, and says why the others can’t be picked', async () => {
    await render(draw().view());
    expect(screen.getAllByRole('radio')).toHaveLength(1);
    expect(screen.getByRole('radio', { name: 'Kenji Mori, @kenji' })).toBeOnTheScreen();
    expect(screen.getByText('In the thread')).toBeOnTheScreen();
    expect(screen.getByText('Invited')).toBeOnTheScreen();
  });

  it('names the friend on its button, invites them once, and is done', async () => {
    let answer: (outcome: InviteOutcome) => void = () => undefined;
    const onInvite = jest.fn((_: string) => new Promise<InviteOutcome>((resolve) => (answer = resolve)));
    const { did, view } = draw({ onInvite });
    await render(view());
    expect(screen.getByRole('button', { name: 'Invite' })).toBeDisabled();
    await fireEvent.press(screen.getByRole('radio', { name: 'Kenji Mori, @kenji' }));
    await fireEvent.press(screen.getByRole('button', { name: 'Invite Kenji Mori' }));
    expect(onInvite).toHaveBeenCalledWith(kenji.personId);
    // While it is on its way the choice stays, and a second press sends nothing.
    expect(screen.getByRole('radio', { name: 'Kenji Mori, @kenji' })).toBeDisabled();
    await fireEvent.press(screen.getByTestId('invite-to-thread'));
    expect(onInvite).toHaveBeenCalledTimes(1);
    answer('invited');
    await waitFor(() => expect(did.onInvited).toHaveBeenCalledTimes(1));
  });

  it('says it when the friend can’t be invited, without a reason, and lets them pick again', async () => {
    const { did, view } = draw({ onInvite: () => Promise.resolve('refused') });
    await render(view());
    await fireEvent.press(screen.getByRole('radio', { name: 'Kenji Mori, @kenji' }));
    await fireEvent.press(screen.getByRole('button', { name: 'Invite Kenji Mori' }));
    expect(await screen.findByText('Kenji Mori can’t be invited to this thread.')).toBeOnTheScreen();
    expect(did.onInvited).not.toHaveBeenCalled();
    expect(screen.getByRole('button', { name: 'Invite' })).toBeDisabled();
    expect(screen.getByRole('radio', { name: 'Kenji Mori, @kenji' })).toBeEnabled();
  });

  it('keeps the choice when no answer came, so pressing again is the same invitation', async () => {
    const outcomes: InviteOutcome[] = ['unconfirmed', 'invited'];
    const onInvite = jest.fn((_: string) => Promise.resolve(outcomes.shift()!));
    const { did, view } = draw({ onInvite });
    await render(view());
    await fireEvent.press(screen.getByRole('radio', { name: 'Kenji Mori, @kenji' }));
    await fireEvent.press(screen.getByRole('button', { name: 'Invite Kenji Mori' }));
    expect(
      await screen.findByText('Couldn’t tell if Kenji Mori was invited. Check your connection, then try again.'),
    ).toBeOnTheScreen();
    await fireEvent.press(screen.getByRole('button', { name: 'Try again' }));
    await waitFor(() => expect(did.onInvited).toHaveBeenCalled());
    expect(onInvite).toHaveBeenCalledTimes(2);
  });

  it('says when the thread is full, and offers nobody', async () => {
    const full = Array.from({ length: 9 }, (_, n) => inIt({ ...ravi, personId: `${ravi.personId}-${String(n)}` }));
    await render(draw({ participants: full }).view());
    expect(screen.getByText('This thread is full. Nine people can be in one thread.')).toBeOnTheScreen();
    expect(screen.queryByRole('radio')).toBeNull();
    expect(screen.queryByTestId('invite-to-thread')).toBeNull();
  });

  it('lets go of a friend who got into the thread meanwhile', async () => {
    const zoe = { ...kenji, personId: `${kenji.personId}-2`, displayName: 'Zoe Adler' };
    const { view } = draw({ friends: { ...friends, items: [...friends.items, friend(zoe)] } });
    const shown = await render(view());
    await fireEvent.press(screen.getByRole('radio', { name: 'Kenji Mori, @kenji' }));
    await shown.rerender(view({ participants: [...here, inIt(kenji, { joined: false })] }));
    expect(screen.queryByRole('radio', { name: 'Kenji Mori, @kenji' })).toBeNull();
    expect(screen.getByRole('button', { name: 'Invite' })).toBeDisabled();
  });

  it('says when every friend is in the thread already', async () => {
    const all = [...here, inIt(kenji)];
    await render(draw({ participants: all }).view());
    expect(screen.getByText('All your friends are in this thread already.')).toBeOnTheScreen();
  });

  it('leads to inviting a friend to KnowScroll when there is none yet', async () => {
    const { did, view } = draw({ friends: { ...friends, items: [] } });
    await render(view());
    await fireEvent.press(screen.getByRole('button', { name: 'Invite a friend' }));
    expect(did.onNoFriends).toHaveBeenCalled();
    expect(screen.queryByTestId('invite-to-thread')).toBeNull();
  });

  it('closes itself once the friend is invited, but not when it was closed and opened again meanwhile', async () => {
    jest.useFakeTimers();
    let answer: (outcome: InviteOutcome) => void = () => undefined;
    const onInvite = () => new Promise<InviteOutcome>((resolve) => (answer = resolve));
    const { did, view } = draw({ onInvite });
    const shown = await render(view());
    const send = async () => {
      await fireEvent.press(screen.getByRole('radio', { name: 'Kenji Mori, @kenji' }));
      await fireEvent.press(screen.getByRole('button', { name: 'Invite Kenji Mori' }));
    };
    await send();
    await act(async () => {
      answer('invited');
      await Promise.resolve();
    });
    expect(did.onClose).toHaveBeenCalledTimes(1);

    await send();
    await shown.rerender(view({ visible: false }));
    for (let n = 0; n < 20; n++) await act(async () => jest.advanceTimersByTimeAsync(50));
    await shown.rerender(view());
    await act(async () => {
      answer('invited');
      await Promise.resolve();
    });
    expect(did.onInvited).toHaveBeenCalledTimes(2);
    expect(did.onClose).toHaveBeenCalledTimes(1);
    jest.useRealTimers();
  });

  it('takes back “Couldn’t tell” once the friend is seen among the people', async () => {
    const zoe = { ...kenji, personId: `${kenji.personId}-2`, displayName: 'Zoe Adler' };
    const { view } = draw({
      friends: { ...friends, items: [...friends.items, friend(zoe)] },
      onInvite: () => Promise.resolve('unconfirmed'),
    });
    const shown = await render(view());
    await fireEvent.press(screen.getByRole('radio', { name: 'Kenji Mori, @kenji' }));
    await fireEvent.press(screen.getByRole('button', { name: 'Invite Kenji Mori' }));
    expect(await screen.findByText(/^Couldn’t tell/)).toBeOnTheScreen();
    await shown.rerender(view({ participants: [...here, inIt(kenji, { joined: false })] }));
    expect(screen.queryByText(/^Couldn’t tell/)).toBeNull();
  });
});
