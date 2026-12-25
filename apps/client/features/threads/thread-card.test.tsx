import { fireEvent, render, screen, waitFor, within } from '@testing-library/react-native';
import type { ThreadCall } from '@knowscroll/contracts';
import { DisplayProvider } from '@knowscroll/ui';
import { ThreadCard, ThreadPanel } from './thread-card';
import type { ThreadActions } from './thread-card-parts';
import {
  asha,
  at,
  inIt,
  kenji,
  meera,
  one,
  part,
  participants,
  places,
  ravi,
  standingOf,
  three,
} from './thread-test-people';

const did = {
  onClose: jest.fn(),
  onOpen: jest.fn(),
  onPart: jest.fn(),
  onCall: jest.fn(),
  onMute: jest.fn(),
  onSearch: jest.fn(),
  onInvite: jest.fn(),
  onLeave: jest.fn(),
  onReport: jest.fn(),
  onHide: jest.fn(),
};
beforeEach(() => Object.values(did).forEach((one) => one.mockClear()));

const chat = (over: Partial<ThreadActions> = {}): ThreadActions => ({
  title: 'Moon & tides',
  about: 'A series · 3 parts',
  people: 'You, Ravi Menon and Meera Iyer',
  standing: standingOf(three, places),
  episodes: three,
  participants,
  invites: [],
  places,
  calls: [],
  muted: false,
  hiding: { on: false, busy: false, onChange: did.onHide },
  onOpen: did.onOpen,
  onPart: did.onPart,
  onCall: did.onCall,
  onMap: undefined,
  onMute: did.onMute,
  onSearch: did.onSearch,
  onInvite: did.onInvite,
  onLeave: did.onLeave,
  onReport: did.onReport,
  ...over,
});
const inDisplay = (width: number, node: React.ReactNode) => (
  <DisplayProvider value={{ width, textScale: 1, reducedMotion: true }}>{node}</DisplayProvider>
);
const card = (over?: Partial<ThreadActions>, visible = true) =>
  inDisplay(390, <ThreadCard {...chat(over)} visible={visible} onClose={did.onClose} />);
const panel = (over?: Partial<ThreadActions>) => inDisplay(1440, <ThreadPanel {...chat(over)} />);
const rowOf = (n: number) => within(screen.getByTestId(`part-row-${three[n - 1]!.assetId}`));

const call = (stage: 'open' | 'closed'): ThreadCall =>
  ({
    part: 2,
    assetId: three[1]!.assetId,
    assetRevision: 1,
    question: 'How many bulges?',
    options: ['One', 'Two'],
    stage,
    called: 1,
    of: 3,
    ...(stage === 'closed' ? { reason: 'started' } : {}),
  }) as unknown as ThreadCall;

describe.each([
  ['the card on a phone', card],
  ['the panel on a desktop', panel],
])('a thread in full: %s (D-509)', (_name, show) => {
  it('searches the thread', async () => {
    const view = await render(show());
    await fireEvent.press(screen.getByRole('button', { name: 'Search this thread' }));
    // The card gives the focus back as it goes, and the search has a field for it.
    if (show === card) {
      expect(did.onSearch).not.toHaveBeenCalled();
      await view.rerender(card(undefined, false));
    }
    await waitFor(() => expect(did.onSearch).toHaveBeenCalledTimes(1));
  });

  it('says what the thread is, and who is on which part in words', async () => {
    await render(show());
    expect(screen.getByRole('header', { name: 'Moon & tides' })).toBeTruthy();
    expect(screen.getByText(/A series · 3 parts/)).toBeTruthy();
    expect(rowOf(1).getByText('Part 1 · The Moon and the Sun')).toBeTruthy();
    expect(rowOf(1).getByText('You and Meera Iyer finished')).toBeTruthy();
    expect(rowOf(2).getByText('Next for you · Ravi Menon is on it')).toBeTruthy();
    expect(rowOf(3).getByText('Nobody yet')).toBeTruthy();
    expect(screen.getAllByTestId('part-next', { includeHiddenElements: true })).toHaveLength(1);
  });

  it('says where each person is, with the day, and who started it or has not answered', async () => {
    await render(
      show({
        places: [at(asha, 1, 'finished'), at(ravi, 2)],
        participants: [inIt(ravi, { role: 'starter' }), inIt(asha), inIt(meera), inIt(kenji, { joined: false })],
      }),
    );
    const people = within(screen.getByTestId('thread-people'));
    expect(people.getAllByTestId('person-place').map((line) => line.props['children'] as unknown)).toEqual([
      // A day of another year has its year too.
      expect.stringMatching(/^On Part 2 · Sat 12 Dec( 2026)?$/u),
      expect.stringMatching(/^Finished Part 1 · Sat 12 Dec( 2026)?$/u),
      '@meera',
      'Waiting for an answer',
    ]);
    expect(people.getByText('You')).toBeTruthy();
    expect(people.getAllByLabelText('Started it')).toHaveLength(1);
    expect(people.getAllByLabelText('Invited')).toHaveLength(1);
  });

  it('says who invited somebody who has not answered yet', async () => {
    const waiting = [inIt(ravi, { role: 'starter' }), inIt(asha), inIt(kenji, { joined: false })];
    const line = { person: kenji, by: ravi, afterSequence: 1, invitedAt: '2026-12-12T18:00:00.000Z' };
    const view = await render(show({ participants: waiting, invites: [line] }));
    expect(screen.getByText('Ravi Menon invited them · waiting for an answer')).toBeOnTheScreen();
    await view.rerender(show({ participants: waiting, invites: [{ ...line, by: asha }] }));
    expect(screen.getByText('You invited them · waiting for an answer')).toBeOnTheScreen();
  });

  it('invites a friend into the thread', async () => {
    const view = await render(show());
    await fireEvent.press(screen.getByRole('button', { name: 'Invite a friend to this thread' }));
    if (show === card) await view.rerender(card(undefined, false));
    await waitFor(() => expect(did.onInvite).toHaveBeenCalledTimes(1));
  });

  it('opens the sheet of any part, and has no button for a part that is gone', async () => {
    const episodes = [part(1), part(2), part(3, { state: 'unavailable' })];
    const chosen = { episodes, standing: standingOf(episodes, places) };
    const view = await render(show(chosen));
    await fireEvent.press(
      screen.getByRole('button', { name: 'Part 1 · The Moon and the Sun. You and Meera Iyer finished' }),
    );
    if (show === card) await view.rerender(card(chosen, false));
    await waitFor(() => expect(did.onPart).toHaveBeenCalledWith(episodes[0]));
    expect(did.onOpen).not.toHaveBeenCalled();
    await view.rerender(show(chosen));
    expect(rowOf(3).getByText('This isn’t available any more')).toBeTruthy();
    expect(rowOf(3).queryByRole('button')).toBeNull();
  });

  it('says that a part was updated', async () => {
    const episodes = [part(1), part(2, { state: 'corrected' }), part(3)];
    await render(show({ episodes, standing: standingOf(episodes, places) }));
    expect(rowOf(2).getByLabelText('Updated')).toBeTruthy();
    expect(screen.getByRole('button', { name: /Twice a month.*Updated$/ })).toBeTruthy();
  });

  it('opens the next part, and has no button for it once nothing is left', async () => {
    const view = await render(show());
    await fireEvent.press(screen.getByRole('button', { name: 'Read Part 2' }));
    await waitFor(() => expect(did.onOpen).toHaveBeenCalledWith(three[1]));
    const all = [at(asha, 3, 'finished')];
    await view.rerender(show({ places: all, standing: standingOf(three, all) }));
    expect(screen.queryByRole('button', { name: /^(Read|Watch)/ })).toBeNull();
  });

  it('mutes and unmutes', async () => {
    const view = await render(show());
    await fireEvent.press(screen.getByRole('button', { name: 'Mute this thread' }));
    expect(did.onMute).toHaveBeenLastCalledWith(true);
    await view.rerender(show({ muted: true }));
    await fireEvent.press(screen.getByRole('button', { name: 'Unmute this thread' }));
    expect(did.onMute).toHaveBeenLastCalledWith(false);
  });

  it('hides where the person is, and has no such switch where nobody has a place', async () => {
    const view = await render(show());
    await fireEvent.press(screen.getByRole('switch', { name: 'Hide where I am' }));
    expect(did.onHide).toHaveBeenCalledWith(true);
    const alone = [one()];
    await view.rerender(
      show({ episodes: alone, standing: standingOf(alone), places: [], about: 'A Scroll', hiding: undefined }),
    );
    expect(screen.queryByRole('switch')).toBeNull();
    expect(screen.getByRole('button', { name: 'Black holes. A Scroll' })).toBeTruthy();
    expect(screen.getByRole('button', { name: 'Read it' })).toBeTruthy();
  });

  it('opens the call before a part from its own chip', async () => {
    const view = await render(show({ calls: [call('open')] }));
    expect(rowOf(2).getByText('Call it')).toBeTruthy();
    await fireEvent.press(rowOf(2).getByRole('button', { name: 'Call it. Open the call before Part 2' }));
    await waitFor(() => expect(did.onCall).toHaveBeenCalledWith(2));
    expect(did.onOpen).not.toHaveBeenCalled();
    await view.rerender(show({ calls: [call('closed')] }));
    expect(rowOf(2).queryByRole('button', { name: /^Call it/ })).toBeNull();
  });

  it('has the branch map only when it is offered', async () => {
    const onMap = jest.fn();
    const view = await render(show());
    expect(screen.queryByTestId('thread-map-button')).toBeNull();
    await view.rerender(show({ onMap }));
    await fireEvent.press(screen.getByTestId('thread-map-button'));
    await waitFor(() => expect(onMap).toHaveBeenCalled());
  });

  it('asks once before leaving, in words that say what happens', async () => {
    await render(show());
    await fireEvent.press(screen.getByRole('button', { name: 'Leave thread' }));
    expect(did.onLeave).not.toHaveBeenCalled();
    expect(screen.getByText(/What you wrote stays/)).toBeTruthy();
    await fireEvent.press(screen.getByRole('button', { name: 'Cancel' }));
    expect(screen.queryByText(/What you wrote stays/)).toBeNull();
    await fireEvent.press(screen.getByRole('button', { name: 'Leave thread' }));
    await fireEvent.press(screen.getByRole('button', { name: 'Leave thread' }));
    expect(did.onLeave).toHaveBeenCalledTimes(1);
  });

  it('asks who a report is about, and never offers the person themself', async () => {
    const view = await render(show());
    await fireEvent.press(screen.getByRole('button', { name: 'Report' }));
    expect(screen.queryByRole('button', { name: 'Report Asha Rao' })).toBeNull();
    await fireEvent.press(screen.getByRole('button', { name: 'Report Meera Iyer' }));
    if (show === card) await view.rerender(card(undefined, false));
    await waitFor(() => expect(did.onReport).toHaveBeenCalledWith(meera));
  });

  it('has somebody who has not answered yet only among the people', async () => {
    const alone = [one()];
    const invited = [inIt(asha, { role: 'starter' }), inIt(ravi, { joined: false })];
    await render(show({ episodes: alone, standing: standingOf(alone), places: [], participants: invited }));
    expect(screen.getByText('Ravi Menon')).toBeOnTheScreen();
    expect(screen.getByText('Invited')).toBeOnTheScreen();
    // No face on the world as if they were there, and nobody to report yet.
    expect(screen.queryByTestId(`face-${ravi.personId}`, { includeHiddenElements: true })).toBeNull();
    expect(screen.queryByRole('button', { name: 'Report' })).toBeNull();
  });

  it('has nobody to report in a thread the others have left', async () => {
    await render(show({ participants: [inIt(asha)] }));
    expect(screen.getByRole('button', { name: 'Leave thread' })).toBeTruthy();
    expect(screen.queryByRole('button', { name: 'Report' })).toBeNull();
  });
});

describe('the card on a phone', () => {
  it('closes before it opens a part', async () => {
    const order: string[] = [];
    did.onClose.mockImplementationOnce(() => order.push('close'));
    did.onOpen.mockImplementationOnce(() => order.push('open'));
    await render(card());
    await fireEvent.press(screen.getByRole('button', { name: 'Read Part 2' }));
    await waitFor(() => expect(order).toEqual(['close', 'open']));
  });

  it('is gone before the sheet of a part comes: a phone shows only one at a time', async () => {
    const view = await render(card());
    await fireEvent.press(screen.getByRole('button', { name: /^Part 2 · Twice a month/ }));
    expect(did.onClose).toHaveBeenCalledTimes(1);
    expect(did.onPart).not.toHaveBeenCalled();
    await view.rerender(card(undefined, false));
    await waitFor(() => expect(did.onPart).toHaveBeenCalledWith(three[1]));
  });
});

it('the panel pauses your next part while that plays beside it, and opens it when another one plays', async () => {
  const onToggle = jest.fn();
  const next = three[1]!;
  const plays = (episode: (typeof three)[number], playing: boolean) =>
    panel({ player: { episode, playing, onToggle } });
  const view = await render(plays(next, true));
  await fireEvent.press(screen.getByRole('button', { name: 'Pause Part 2' }));
  expect(onToggle).toHaveBeenCalledTimes(1);
  expect(screen.queryByRole('button', { name: 'Read Part 2' })).toBeNull();
  await view.rerender(plays(next, false));
  expect(screen.getByRole('button', { name: 'Play Part 2' })).toBeTruthy();
  await view.rerender(plays(three[2]!, true));
  await fireEvent.press(screen.getByRole('button', { name: 'Read Part 2' }));
  expect(did.onOpen).toHaveBeenCalledWith(next);
});

it('the panel goes back to its ways out once a person to report was chosen', async () => {
  await render(panel());
  await fireEvent.press(screen.getByRole('button', { name: 'Report' }));
  await fireEvent.press(screen.getByRole('button', { name: 'Report Ravi Menon' }));
  expect(did.onReport).toHaveBeenCalledTimes(1);
  expect(screen.getByRole('button', { name: 'Leave thread' })).toBeOnTheScreen();
  expect(screen.queryByText(/Who is it about/)).toBeNull();
});
