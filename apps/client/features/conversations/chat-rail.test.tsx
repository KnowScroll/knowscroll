import { fireEvent, render, screen } from '@testing-library/react-native';
import { DisplayProvider } from '@knowscroll/ui';
import { ChatRail } from './chat-rail';
import type { ChatActions } from './name-card-parts';
import type { SharedHere } from './shared-here';

jest.mock('expo-router', () => ({ useRouter: () => ({ push: jest.fn() }) }));

const peer = {
  kind: 'person' as const,
  personId: '0199a000-0000-7000-8000-000000000002',
  handle: 'ci.ravi',
  displayName: 'Ravi',
};
const card: SharedHere = {
  kind: 'scroll',
  title: 'Why the Moon and Sun make tides',
  at: new Date('2026-10-26T08:00:00.000Z'),
  assetId: '0199a000-0000-7000-8000-000000000101',
  by: 'Ravi',
};
const act = { onSearch: jest.fn(), onMute: jest.fn(), onLeave: jest.fn(), onBlock: jest.fn(), onReport: jest.fn() };
const rail = (props: Partial<ChatActions> = {}) =>
  render(
    <DisplayProvider value={{ width: 1440, textScale: 1, reducedMotion: true }}>
      <ChatRail
        peer={peer}
        muted={false}
        ended={false}
        accountDeleted={false}
        shared={[]}
        complete
        onUniverse={undefined}
        onStartThread={undefined}
        {...act}
        {...props}
      />
    </DisplayProvider>,
  );

describe('the "In this chat" panel', () => {
  it('holds who it is, what was shared here, and what can be done', async () => {
    const onStartThread = jest.fn();
    const onUniverse = jest.fn();
    await rail({ shared: [card], onUniverse, onStartThread });
    expect(screen.getByRole('header', { name: 'Ravi' })).toBeOnTheScreen();
    expect(screen.getByText('@ci.ravi')).toBeOnTheScreen();
    expect(screen.getByText('Why the Moon and Sun make tides')).toBeOnTheScreen();
    await fireEvent.press(screen.getByRole('button', { name: 'Start a thread' }));
    expect(onStartThread).toHaveBeenCalledTimes(1);
    await fireEvent.press(screen.getByRole('button', { name: 'Visit Ravi’s universe' }));
    expect(onUniverse).toHaveBeenCalledTimes(1);
    await fireEvent.press(screen.getByRole('button', { name: 'Mute notifications' }));
    expect(act.onMute).toHaveBeenCalledWith(true);
    await fireEvent.press(screen.getByRole('button', { name: 'Search this chat' }));
    expect(act.onSearch).toHaveBeenCalledTimes(1);
    await fireEvent.press(screen.getByRole('button', { name: 'Report Ravi' }));
    expect(act.onReport).toHaveBeenCalledTimes(1);
  });

  it('offers nothing that cannot be done', async () => {
    await rail();
    expect(screen.queryByTestId('chat-rail-thread')).toBeNull();
    expect(screen.queryByRole('button', { name: /universe/ })).toBeNull();
  });

  it('asks before it blocks, and keeps the rest of the panel while it asks', async () => {
    await rail();
    await fireEvent.press(screen.getByRole('button', { name: 'Block Ravi' }));
    expect(screen.getByText(/^Blocking stops new messages/)).toBeOnTheScreen();
    expect(screen.getByRole('button', { name: 'Mute notifications' })).toBeOnTheScreen();
    await fireEvent.press(screen.getByRole('button', { name: 'Block Ravi' }));
    expect(act.onBlock).toHaveBeenCalledTimes(1);
  });
});
