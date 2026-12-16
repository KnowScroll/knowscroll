import { fireEvent, render, screen, waitFor } from '@testing-library/react-native';
import { AccessibilityInfo } from 'react-native';
import { DisplayProvider } from '@knowscroll/ui';
import { NameCard, type NameCardProps } from './name-card';
import type { SharedHere } from './shared-here';

const mockPush = jest.fn();
jest.mock('expo-router', () => ({ useRouter: () => ({ push: mockPush }) }));
beforeEach(() => mockPush.mockClear());

const id = (n: number) => `0199a000-0000-7000-8000-${n.toString(16).padStart(12, '0')}`;
const peer = { kind: 'person' as const, personId: id(2), handle: 'ravi', displayName: 'Ravi Menon' };
const scroll = (n: number): SharedHere => ({
  kind: 'scroll',
  title: `Scroll ${String(n)}`,
  at: new Date('2026-12-16T08:00:00.000Z'),
  assetId: id(100 + n),
  by: 'Ravi Menon',
});
const thread: SharedHere = {
  kind: 'thread',
  title: 'Moon & tides',
  at: new Date('2026-12-15T08:00:00.000Z'),
  assetId: id(200),
  thread: { threadId: id(300), membershipId: id(301), membershipRevision: 1 },
  people: ['Ravi Menon', 'Meera Iyer'],
};

const act = {
  onClose: jest.fn(),
  onUniverse: jest.fn(),
  onStartThread: jest.fn(),
  onSearch: jest.fn(),
  onMute: jest.fn(),
  onLeave: jest.fn(),
  onBlock: jest.fn(),
  onReport: jest.fn(),
};
beforeEach(() => Object.values(act).forEach((one) => one.mockClear()));

const card = (props: Partial<NameCardProps> = {}) => (
  <DisplayProvider value={{ width: 390, textScale: 1, reducedMotion: true }}>
    <NameCard
      visible
      from={undefined}
      peer={peer}
      muted={false}
      ended={false}
      accountDeleted={false}
      shared={[]}
      complete
      {...act}
      {...props}
    />
  </DisplayProvider>
);
const press = (name: string | RegExp) => fireEvent.press(screen.getByRole('button', { name }));

describe('the card behind a friend’s name', () => {
  it('says who it is, whole, with what can be done and the ways out', async () => {
    await render(card());
    expect(screen.getByRole('header', { name: 'Ravi Menon' })).toBeOnTheScreen();
    expect(screen.getByText('@ravi')).toBeOnTheScreen();
    await press('Mute notifications');
    expect(act.onMute).toHaveBeenCalledWith(true);
    for (const name of ['Visit Ravi Menon’s universe', 'Start thread', 'Leave conversation', 'Report Ravi Menon'])
      expect(screen.getByRole('button', { name })).toBeOnTheScreen();
  });

  it('turns a muted chat’s notifications on again', async () => {
    await render(card({ muted: true }));
    await press('Unmute notifications');
    expect(act.onMute).toHaveBeenCalledWith(false);
  });

  it('closes, and then visits their universe', async () => {
    await render(card());
    await press('Visit Ravi Menon’s universe');
    expect(act.onClose).toHaveBeenCalledTimes(1);
    expect(act.onUniverse).toHaveBeenCalledTimes(1);
  });

  it('has no button for what cannot be done', async () => {
    await render(card({ onUniverse: undefined, onStartThread: undefined }));
    expect(screen.queryByRole('button', { name: /universe/ })).toBeNull();
    expect(screen.queryByRole('button', { name: 'Start thread' })).toBeNull();
  });

  it('asks once before it leaves, in words that say what happens', async () => {
    await render(card());
    await press('Leave conversation');
    expect(
      screen.getByText(
        'Leave this conversation? It leaves your Talk and Ravi Menon can’t send anything more. They keep what they already have.',
      ),
    ).toBeOnTheScreen();
    await press('Cancel');
    expect(act.onLeave).not.toHaveBeenCalled();
    await press('Leave conversation');
    await press('Leave conversation');
    expect(act.onLeave).toHaveBeenCalledTimes(1);
  });

  it('says it only removes a chat the friend has left', async () => {
    await render(card({ ended: true }));
    await press('Leave conversation');
    expect(screen.getByText('Remove this conversation from Talk? Ravi Menon has already left.')).toBeOnTheScreen();
  });

  it('asks once before it blocks', async () => {
    await render(card());
    await press('Block Ravi Menon');
    expect(
      screen.getByText('Blocking stops new messages and shared links between you. Ravi Menon isn’t told.'),
    ).toBeOnTheScreen();
    expect(act.onBlock).not.toHaveBeenCalled();
    await press('Block Ravi Menon');
    expect(act.onBlock).toHaveBeenCalledTimes(1);
  });

  it('begins with the actions again the next time it is opened', async () => {
    await render(card());
    await press('Block Ravi Menon');
    await screen.rerender(card({ visible: false }));
    await waitFor(() => expect(screen.queryByText('@ravi')).toBeNull());
    await screen.rerender(card());
    expect(screen.queryByText(/^Blocking stops/)).toBeNull();
  });

  it('has nobody to visit, block or report when the account is deleted', async () => {
    const gone = { ...peer, handle: 'deleted.account', displayName: 'Deleted account' };
    await render(card({ peer: gone, accountDeleted: true, ended: true, onUniverse: undefined }));
    expect(screen.getByRole('header', { name: 'Deleted account' })).toBeOnTheScreen();
    expect(screen.queryByText('@deleted.account')).toBeNull();
    expect(screen.queryByRole('button', { name: /^(Block|Report)/ })).toBeNull();
    expect(screen.getByRole('button', { name: 'Leave conversation' })).toBeOnTheScreen();
  });

  it('reports only after it has gone, so two sheets never stand over each other', async () => {
    await render(card());
    await press('Report Ravi Menon');
    expect(act.onClose).toHaveBeenCalledTimes(1);
    expect(act.onReport).not.toHaveBeenCalled();
    await screen.rerender(card({ visible: false }));
    await waitFor(() => expect(act.onReport).toHaveBeenCalledTimes(1));
  });

  it('opens the search of this chat once it has gone, so the cursor can stay in its field', async () => {
    await render(card());
    await press('Search this chat');
    expect(act.onClose).toHaveBeenCalledTimes(1);
    expect(act.onSearch).not.toHaveBeenCalled();
    await screen.rerender(card({ visible: false }));
    await waitFor(() => expect(act.onSearch).toHaveBeenCalledTimes(1));
  });

  it('opens what was shared here', async () => {
    await render(card({ shared: [scroll(1), thread] }));
    expect(screen.getByText('Thread · you, Ravi Menon and Meera Iyer')).toBeOnTheScreen();
    await fireEvent.press(screen.getByRole('link', { name: /^Scroll 1/ }));
    expect(mockPush).toHaveBeenLastCalledWith(`/scroll/${id(101)}`);
    await fireEvent.press(screen.getByRole('link', { name: /^Moon & tides/ }));
    expect(mockPush).toHaveBeenLastCalledWith(`/threads/${id(300)}?m=${id(301)}&r=1`);
    expect(act.onClose).toHaveBeenCalledTimes(2);
  });

  it('shows five of what was shared, and the rest when asked', async () => {
    await render(card({ shared: Array.from({ length: 7 }, (_, n) => scroll(n)) }));
    expect(screen.getAllByRole('link')).toHaveLength(5);
    await press('Show 2 more');
    expect(screen.getAllByRole('link')).toHaveLength(7);
    expect(screen.queryByRole('button', { name: /more$/ })).toBeNull();
  });

  it('lists two threads about the same Scroll with the same name as two', async () => {
    const complaint = jest.spyOn(console, 'error').mockImplementation(() => undefined);
    const again = {
      ...thread,
      thread: { threadId: id(310), membershipId: id(311), membershipRevision: 1 },
    } as SharedHere;
    await render(card({ shared: [thread, again] }));
    expect(screen.getAllByRole('link', { name: /^Moon & tides/ })).toHaveLength(2);
    expect(complaint).not.toHaveBeenCalled();
    complaint.mockRestore();
  });

  it('never says nothing was shared while older messages are not read', async () => {
    await render(card({ complete: false }));
    expect(screen.getByText('None in the recent messages.')).toBeOnTheScreen();
    await screen.rerender(card());
    expect(screen.getByText('Nothing has been shared in this chat yet.')).toBeOnTheScreen();
  });

  it('says its list is from the recent messages while older ones are not read', async () => {
    await render(card({ complete: false, shared: [scroll(1)] }));
    expect(screen.getByText('From the recent messages.')).toBeOnTheScreen();
    await screen.rerender(card({ shared: [scroll(1)] }));
    expect(screen.queryByText('From the recent messages.')).toBeNull();
  });

  it('reads its question out on an iPhone, where the button that asked has gone', async () => {
    const said = jest.spyOn(AccessibilityInfo, 'announceForAccessibility').mockImplementation(() => undefined);
    await render(card());
    await press('Block Ravi Menon');
    expect(said).toHaveBeenCalledWith(expect.stringMatching(/^Blocking stops new messages/));
    said.mockRestore();
  });
});
