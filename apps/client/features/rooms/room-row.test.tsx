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
const mark = (kind: string) => screen.queryByTestId(`${rowId}-${kind}`, { includeHiddenElements: true });

describe('a room in Talk’s list', () => {
  it('says that it is private, or that you are invited and to what', async () => {
    await wrap(<RoomRow item={item({ room: { ...room, kind: 'private' } })} />);
    expect(screen.getByText('Private')).toBeOnTheScreen();
    await screen.unmount();
    await wrap(<RoomRow item={item({ room: { ...room, kind: 'private' }, standing: 'invited' })} />);
    expect(screen.getByText('Invited')).toBeOnTheScreen();
    expect(screen.getByRole('link', { name: /^Private room .*, You’re invited to this room$/ })).toBeOnTheScreen();
  });

  it('shows an "@ 2" badge for two unread mentions, and says so in the row’s name', async () => {
    await wrap(<RoomRow item={item({ mentions: 2 })} />);
    expect(mark('mentions')).toHaveTextContent('@ 2');
    expect(screen.getByRole('link', { name: /2 mentions/ })).toBeOnTheScreen();
    expect(mark('count')).toBeNull();
  });

  it('shows "99+" for a room set to All messages with more than 99 unread (the server caps the count at 99)', async () => {
    await wrap(<RoomRow item={item({ notify: 'all', unread: 99 })} />);
    expect(mark('count')).toHaveTextContent('99+');
    expect(screen.getByRole('link', { name: /99\+ new messages/ })).toBeOnTheScreen();
  });

  it('shows a muted mark for a room set to Off, and nothing for a room with nothing new', async () => {
    await wrap(<RoomRow item={item({ notify: 'off' })} />);
    expect(mark('muted')).not.toBeNull();
    expect(screen.getByRole('link', { name: /notifications off/ })).toBeOnTheScreen();
    await screen.unmount();
    await wrap(<RoomRow item={item({ mentions: 0 })} />);
    for (const kind of ['mentions', 'count', 'muted']) expect(mark(kind)).toBeNull();
    expect(screen.getByTestId(rowId)).toBeOnTheScreen();
  });
});

describe('a room that a search found', () => {
  it('says that it is a room, with the words marked in its name and no marks', async () => {
    const words = room.name.slice(0, 3);
    await wrap(<RoomRow item={item({ notify: 'all', unread: 99, mentions: 2 })} found={words} />);
    expect(screen.getByTestId('found-words')).toHaveTextContent(words);
    expect(screen.getByText(/^Room · /)).toBeOnTheScreen();
    for (const kind of ['mentions', 'count', 'muted']) expect(mark(kind)).toBeNull();
    await screen.unmount();
    await wrap(<RoomRow item={item({ room: { ...room, kind: 'private' } })} found={words} />);
    expect(screen.getByText(/^Private room · /)).toBeOnTheScreen();
    expect(screen.queryByText('Private')).toBeNull();
  });
});
