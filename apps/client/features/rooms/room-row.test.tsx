import type * as React from 'react';
import { render, screen } from '@testing-library/react-native';
import type { RoomListItem } from '@knowscroll/contracts';
import { DisplayProvider } from '@knowscroll/ui';
import { id, room } from './room-fixtures';
import { RoomRow } from './room-row';

jest.mock('expo-router', () => ({ useRouter: () => ({ push: jest.fn() }) }));

const item = (patch: Partial<RoomListItem> = {}): RoomListItem => ({
  room,
  standing: 'member',
  notify: 'mentions',
  ...patch,
});
const wrap = (node: React.ReactNode) =>
  render(<DisplayProvider value={{ width: 390, textScale: 1, reducedMotion: true }}>{node}</DisplayProvider>);
const rowId = `talk-room-${id(1)}`;

describe('a room in Talk’s list', () => {
  it('shows an "@ 2" badge for two unread mentions, and says so in the row’s name', async () => {
    await wrap(<RoomRow item={item({ mentions: 2 })} />);
    expect(screen.getByTestId(`talk-room-mentions-${id(1)}`)).toHaveTextContent('@ 2');
    expect(screen.getByRole('link', { name: /2 mentions/ })).toBeOnTheScreen();
    expect(screen.queryByTestId(`talk-room-unread-${id(1)}`)).toBeNull();
  });

  it('shows "99+" for a room set to All messages with more than 99 unread (the server caps the count at 99)', async () => {
    await wrap(<RoomRow item={item({ notify: 'all', unread: 99 })} />);
    expect(screen.getByTestId(`talk-room-unread-${id(1)}`)).toHaveTextContent('99+');
    expect(screen.getByRole('link', { name: /99\+ new messages/ })).toBeOnTheScreen();
  });

  it('shows a muted mark for a room set to Off, and nothing for a room with nothing new', async () => {
    await wrap(<RoomRow item={item({ notify: 'off' })} />);
    expect(screen.getByTestId(`talk-room-muted-${id(1)}`)).toBeOnTheScreen();
    expect(screen.getByRole('link', { name: /notifications off/ })).toBeOnTheScreen();
    await screen.unmount();
    await wrap(<RoomRow item={item({ mentions: 0 })} />);
    for (const kind of ['mentions', 'unread', 'muted'])
      expect(screen.queryByTestId(`talk-room-${kind}-${id(1)}`)).toBeNull();
    expect(screen.getByTestId(rowId)).toBeOnTheScreen();
  });
});
