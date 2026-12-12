import type * as React from 'react';
import { fireEvent, render, screen, within } from '@testing-library/react-native';
import { DisplayProvider } from '@knowscroll/ui';
import { ChannelList } from './channel-list';
import { channelsReady, channelsState, id, member, privateMember, row } from './room-fixtures';

const wrap = (node: React.ReactNode) =>
  render(<DisplayProvider value={{ width: 390, textScale: 1, reducedMotion: true }}>{node}</DisplayProvider>);

const handlers = () => ({
  onOpen: jest.fn(),
  onWatch: jest.fn(),
  onAllThreads: jest.fn(),
  onRoomMenu: jest.fn(),
});
const list = (props: Partial<React.ComponentProps<typeof ChannelList>> = {}) => (
  <ChannelList view={member()} channels={channelsState()} current={{ kind: 'general' }} {...handlers()} {...props} />
);

describe('the channel list (V5_P02)', () => {
  it('is a navigation landmark named for the room, with the rows in v5’s order', async () => {
    await wrap(list());
    expect(screen.getByLabelText('Space room: channels and threads')).toHaveProp('role', 'navigation');
    const order = screen
      .getAllByTestId(/^channel-row-[0-9a-f-]+$/)
      .map((entry) => String(entry.props.testID).replace('channel-row-', ''));
    expect(order).toEqual([id(5), id(20), id(21), id(30), id(31), id(32)]);
    // Channels, then Threads, as headings.
    expect(screen.getByRole('header', { name: 'Channels' })).toBeOnTheScreen();
    expect(screen.getByRole('header', { name: 'Threads' })).toBeOnTheScreen();
  });

  it('gives every row one shape: a name and one small line, and the line is facts', async () => {
    await wrap(list());
    expect(within(screen.getByTestId(`channel-row-${id(5)}`)).getByText('general')).toBeOnTheScreen();
    expect(
      within(screen.getByTestId(`channel-row-${id(20)}`)).getByText('Nova posted a find · 12 min'),
    ).toBeOnTheScreen();
    expect(within(screen.getByTestId(`channel-row-${id(21)}`)).getByText('pinned · 4 replies')).toBeOnTheScreen();
    expect(
      within(screen.getByTestId(`channel-row-${id(30)}`)).getByText('Scroll · 6 replies · Kenji last'),
    ).toBeOnTheScreen();
    expect(
      within(screen.getByTestId(`channel-row-${id(31)}`)).getByText('question · waiting for an answer'),
    ).toBeOnTheScreen();
    expect(
      within(screen.getByTestId(`channel-row-${id(32)}`)).getByText('debate · closes in 2 days'),
    ).toBeOnTheScreen();
  });

  it('marks a row that has something new with a dot that reads "new", and no other row', async () => {
    await wrap(list());
    expect(within(screen.getByTestId(`channel-row-${id(20)}`)).getByRole('img', { name: 'new' })).toBeOnTheScreen();
    expect(within(screen.getByTestId(`channel-row-${id(30)}`)).getByRole('img', { name: 'new' })).toBeOnTheScreen();
    expect(screen.getAllByRole('img', { name: 'new' })).toHaveLength(2);
    expect(within(screen.getByTestId(`channel-row-${id(5)}`)).queryByRole('img', { name: 'new' })).toBeNull();
  });

  it('marks the channel you are in, and only that one', async () => {
    await wrap(list({ current: { kind: 'discussion', discussionId: id(21) } }));
    expect(screen.getByTestId(`channel-row-${id(21)}`)).toHaveProp('aria-current', 'page');
    expect(screen.getByTestId(`channel-row-${id(5)}`)).not.toHaveProp('aria-current', 'page');
    await wrap(list({ current: { kind: 'feed' } }));
    expect(screen.getByTestId(`channel-row-${id(20)}`)).toHaveProp('aria-current', 'page');
  });

  it('opens a row, and says how many threads there are in all', async () => {
    const calls = handlers();
    await wrap(list(calls));
    await fireEvent.press(screen.getByTestId(`channel-row-${id(30)}`));
    expect(calls.onOpen).toHaveBeenCalledWith(expect.objectContaining({ discussionId: id(30), kind: 'scroll' }));
    await fireEvent.press(screen.getByRole('link', { name: 'All 9 threads' }));
    expect(calls.onAllThreads).toHaveBeenCalledTimes(1);
    expect(screen.getByText('All 9')).toBeOnTheScreen();
  });

  it('shows a Watch together row first, with the Live tag, only while a session is on', async () => {
    const calls = handlers();
    const watch = { sessionId: id(50), title: 'A Star in Balance', live: true as const };
    await wrap(list({ channels: channelsState({ view: channelsReady({ watch }) }), ...calls }));
    const first = screen.getAllByRole('link')[0]!;
    expect(first).toBe(screen.getByTestId('channel-watch'));
    expect(within(first).getByText('Live')).toBeOnTheScreen();
    expect(within(first).getByText('A Star in Balance')).toBeOnTheScreen();
    await fireEvent.press(first);
    expect(calls.onWatch).toHaveBeenCalledTimes(1);
  });

  it('offers no Watch row, and no Live tag, when nothing is on', async () => {
    await wrap(list());
    expect(screen.queryByTestId('channel-watch')).toBeNull();
    expect(screen.queryByText('Live')).toBeNull();
  });

  it('offers to start a Reel while one can be watched together, with no tag', async () => {
    await wrap(list({ view: member({ watch: { state: 'ready' } }) }));
    const watch = screen.getByTestId('channel-watch');
    expect(within(watch).getByText('Start a Reel')).toBeOnTheScreen();
    expect(within(watch).queryByText('Live')).toBeNull();
  });

  it('shows only # general and who lives here in a room that has nothing else yet (V5_03 Day 1)', async () => {
    const day1 = channelsReady({
      channels: [row(5, { kind: 'general', title: 'General' })],
      threads: { rows: [], total: 0 },
    });
    await wrap(list({ channels: channelsState({ view: day1 }) }));
    expect(screen.getAllByTestId(/^channel-row-/)).toHaveLength(1);
    expect(screen.queryByRole('header', { name: 'Threads' })).toBeNull();
    expect(screen.queryByTestId('channel-list-all')).toBeNull();
    expect(screen.getByTestId('channel-list-residents')).toHaveTextContent('Nova and Halley live here');
    expect(screen.queryByText(/Activities/)).toBeNull();
  });

  it('keeps # general there while the list loads or cannot be read, and never says the room has nothing', async () => {
    await wrap(list({ channels: { phase: 'loading', view: undefined, offline: false } }));
    expect(screen.getByTestId(`channel-row-${id(5)}`)).toBeOnTheScreen();
    expect(screen.getByLabelText('Loading channels')).toBeOnTheScreen();
    await wrap(list({ channels: { phase: 'failed', view: undefined, offline: true } }));
    expect(screen.getByText('The list isn’t available right now. Check your connection.')).toBeOnTheScreen();
  });

  it('draws the room’s sky in the list, as stars and "3 of 7", and opens the room menu from the band', async () => {
    const calls = handlers();
    await wrap(list(calls));
    expect(screen.getByRole('img', { name: 'Room sky: 3 of 7 stars' })).toBeOnTheScreen();
    expect(screen.getByText('3 of 7')).toBeOnTheScreen();
    await fireEvent.press(screen.getByRole('button', { name: 'Room menu' }));
    expect(calls.onRoomMenu).toHaveBeenCalledTimes(1);
  });
});

describe('the channel list of a private room', () => {
  it('says it is a private room, and draws no sky and no residents', async () => {
    await wrap(list({ view: privateMember('member') }));
    expect(screen.getByText('A private room')).toBeOnTheScreen();
    expect(screen.queryByTestId('channel-list-sky')).toBeNull();
    expect(screen.queryByTestId('channel-list-residents')).toBeNull();
    expect(screen.queryByText(/Invite-only/)).toBeNull();
  });
});
