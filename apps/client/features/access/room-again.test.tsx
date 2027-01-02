import { useEffect, useState, type ReactNode } from 'react';
import { act, renderRouter, screen } from 'expo-router/testing-library';
import { Stack } from 'expo-router';
import type { Text } from 'react-native';
import { DisplayProvider } from '@knowscroll/ui';
import Room from '../../app/rooms/[roomId]';
import RoomLayout from '../../app/rooms/[roomId]/_layout';
import RoomFeed from '../../app/rooms/[roomId]/feed';
import { AccountAccessForTest, type AccountAccess } from '../../providers/account-access';
import { without } from './access.fixture';
import { gatedScreens } from './screen-gate';

jest.mock('./load-closed-screen', () => ({
  loadClosedScreen: () => Promise.resolve(jest.requireActual<object>('./coming/closed-screen')),
}));
jest.mock('../../providers/account-scope', () => ({
  useAccountScopeIfPresent: () => ({ state: { status: 'signed_out' } }),
  useAccountInitial: () => undefined,
}));
jest.mock('../rooms/room-workspace', () => ({ RoomWorkspace: ({ children }: { children: ReactNode }) => children }));
jest.mock('../rooms/room-screen', () => {
  const { Text: Line } = jest.requireActual<{ Text: typeof Text }>('react-native');
  return { RoomScreen: ({ roomId }: { roomId: string }) => <Line>{`room ${roomId}`}</Line> };
});

/** The real files of a room's address under the real gate: what the navigator inside a room knows when rooms come back. */
const gated = gatedScreens('', false);
let tell: (access: AccountAccess) => void;
function Root() {
  const [access, setAccess] = useState<AccountAccess>(without({}));
  useEffect(() => void (tell = setAccess), []);
  return (
    <DisplayProvider value={{ width: 360, textScale: 1, reducedMotion: true }}>
      <AccountAccessForTest value={access}>
        <Stack screenLayout={gated} />
      </AccountAccessForTest>
    </DisplayProvider>
  );
}

it.each(['/rooms/r1', '/rooms/r1/feed'])(
  'a room that was open at %s is that room again after rooms were away',
  async (at) => {
    await renderRouter(
      {
        _layout: Root,
        'rooms/[roomId]/_layout': RoomLayout,
        'rooms/[roomId]/index': Room,
        'rooms/[roomId]/feed': RoomFeed,
      },
      { initialUrl: at },
    );
    expect(screen.getByText('room r1')).toBeOnTheScreen();
    await act(() => tell(without({ rooms: 'coming' })));
    expect(await screen.findByText('Rooms are on their way')).toBeOnTheScreen();
    expect(screen.queryByText(/^room/)).toBeNull();
    await act(() => tell(without({})));
    expect(await screen.findByText('room r1')).toBeOnTheScreen();
  },
);
