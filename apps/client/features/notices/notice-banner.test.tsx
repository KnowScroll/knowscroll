import type * as React from 'react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { act, fireEvent, render, screen, waitFor } from '@testing-library/react-native';
import type { AccountScope, AccountScopeState } from '@knowscroll/client-core';
import type { Notice } from '@knowscroll/contracts';
import { DisplayProvider } from '@knowscroll/ui';
import { defaultDevicePreferences, type DevicePreferences } from '../account/device-preferences';
import { DevicePreferencesProvider } from '../../providers/device-preferences';
import { NoticeBanner, NoticeBannerHost } from './notice-banner';

const mockPush = jest.fn();
let mockPathname = '/conversations';
jest.mock('expo-router', () => ({
  useRouter: () => ({ push: mockPush }),
  usePathname: () => mockPathname,
}));
let mockAccount: AccountScopeState = { status: 'signed_out', reason: 'none' };
jest.mock('../../providers/account-scope', () => ({
  useAccountScopeIfPresent: () => ({ state: mockAccount, manager: { refresh: jest.fn() } }),
}));
jest.mock('../../platform/command-id', () => ({
  newCommandId: () => jest.requireActual<{ randomUUID: () => string }>('node:crypto').randomUUID(),
}));

const id = (n: number) => `0199c000-0000-7000-8000-${n.toString(16).padStart(12, '0')}`;
const roomA = id(1);
const roomB = id(2);
const omar = { kind: 'person' as const, personId: id(30), handle: 'ci.omar', displayName: 'Omar' };
const notice = (n: number, patch: Partial<Notice> = {}): Notice => ({
  noticeId: id(100 + n),
  kind: 'mention',
  room: { roomId: roomA, name: 'Black Hole Hours' },
  discussionId: id(5),
  messageSequence: n,
  actor: omar,
  preview: '@Mira did Part 2 say how big the ring would look?',
  createdAt: '2026-12-12T08:00:00.000Z',
  ...patch,
});
const wrap = (node: React.ReactNode) =>
  render(<DisplayProvider value={{ width: 390, textScale: 1, reducedMotion: true }}>{node}</DisplayProvider>);

describe('the banner (V6_P08)', () => {
  it('says which room, that it is now, who mentioned the person and the first words', async () => {
    await wrap(<NoticeBanner notice={notice(1)} onOpen={jest.fn()} onClose={jest.fn()} />);
    expect(screen.getByText('Black Hole Hours · now')).toBeOnTheScreen();
    expect(screen.getByText('Omar mentioned you')).toBeOnTheScreen();
    expect(screen.getByText('“@Mira did Part 2 say how big the ring would look?”')).toBeOnTheScreen();
  });

  it('opens on a tap and closes on its own button', async () => {
    const onOpen = jest.fn();
    const onClose = jest.fn();
    await wrap(<NoticeBanner notice={notice(1)} onOpen={onOpen} onClose={onClose} />);
    await fireEvent.press(screen.getByRole('button', { name: 'Open Black Hole Hours at the message' }));
    expect(onOpen).toHaveBeenCalledTimes(1);
    await fireEvent.press(screen.getByRole('button', { name: 'Close' }));
    expect(onClose).toHaveBeenCalledTimes(1);
  });
});

/** A labelled stand-in for the server's notices: the list the next read returns, and what was marked read. */
function setup(first: readonly Notice[] = []) {
  let items = first;
  const markRead = jest.fn((_input: unknown) => Promise.resolve({ marked: 1 }));
  const queryClient = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  const scope = {
    active: true,
    queryClient,
    queryKey: (...parts: readonly (string | number)[]) => ['scope', 'test', ...parts],
    api: { notices: { read: () => Promise.resolve({ items }), markRead } },
  } as unknown as AccountScope;
  mockAccount = { status: 'signed_in', scope };
  return {
    markRead,
    queryClient,
    /** The first read has landed, so the banner knows what was already waiting. */
    firstRead: async () => {
      await waitFor(() => expect(queryClient.getQueryData(['scope', 'test', 'talk', 'notices'])).toBeDefined());
      // The banner reads the list in an effect after the render that shows it: let that finish before anything arrives.
      await act(async () => {
        await new Promise((resolve) => setTimeout(resolve, 20));
      });
    },
    /** Something arrives, and the person's inbox hint reads Talk's queries again. */
    arrive: async (next: readonly Notice[]) => {
      items = next;
      await act(() => queryClient.invalidateQueries({ queryKey: ['scope', 'test', 'talk'] }));
    },
  };
}
const mount = (preferences: Partial<DevicePreferences> = {}) =>
  render(
    <QueryClientProvider
      client={mockAccount.status === 'signed_in' ? mockAccount.scope.queryClient : new QueryClient()}
    >
      <DevicePreferencesProvider initial={{ ...defaultDevicePreferences, ...preferences }}>
        <DisplayProvider value={{ width: 390, textScale: 1, reducedMotion: true }}>
          <NoticeBannerHost />
        </DisplayProvider>
      </DevicePreferencesProvider>
    </QueryClientProvider>,
  );
const invite = (n: number, patch: Partial<Notice> = {}): Notice =>
  notice(n, {
    kind: 'match_invite',
    discussionId: undefined,
    messageSequence: undefined,
    actor: undefined,
    preview: undefined,
    ...patch,
  });
afterEach(() => {
  mockPush.mockClear();
  mockPathname = '/conversations';
});

describe('the banner host', () => {
  it('shows a mention that arrives in another room, and not what was already waiting', async () => {
    const server = setup([notice(1, { noticeId: id(150) })]);
    await mount();
    await server.firstRead();
    expect(screen.queryByTestId('notice-banner')).toBeNull();
    await server.arrive([notice(2), notice(1, { noticeId: id(150) })]);
    expect(await screen.findByText('Omar mentioned you')).toBeOnTheScreen();
    await screen.unmount();
  });

  it('does not show a mention of the room the person is in, and marks that room read instead', async () => {
    mockPathname = `/rooms/${roomA}/t/${id(5)}`;
    const server = setup([]);
    await mount();
    await server.firstRead();
    await server.arrive([notice(2)]);
    await waitFor(() =>
      expect(server.markRead).toHaveBeenCalledWith({ version: 'notices.v1', target: { kind: 'room', roomId: roomA } }),
    );
    expect(screen.queryByTestId('notice-banner')).toBeNull();
    await screen.unmount();
  });

  it('opens the room at the message on a tap, and marks that notice read', async () => {
    const server = setup([]);
    await mount();
    await server.firstRead();
    await server.arrive([notice(2, { room: { roomId: roomB, name: 'Space room' } })]);
    await fireEvent.press(await screen.findByRole('button', { name: 'Open Space room at the message' }));
    expect(mockPush).toHaveBeenCalledWith(`/rooms/${roomB}/t/${id(5)}`);
    expect(server.markRead).toHaveBeenCalledWith({
      version: 'notices.v1',
      target: { kind: 'notices', noticeIds: [id(102)] },
    });
    expect(screen.queryByTestId('notice-banner')).toBeNull();
    await screen.unmount();
  });

  it('marks the notice read when it is closed, and shows the next one after it', async () => {
    const server = setup([]);
    await mount();
    await server.firstRead();
    await server.arrive([notice(3, { actor: { ...omar, displayName: 'Ravi' } }), notice(2)]);
    expect(await screen.findByText('Omar mentioned you')).toBeOnTheScreen();
    await fireEvent.press(screen.getByRole('button', { name: 'Close' }));
    expect(server.markRead).toHaveBeenCalledWith({
      version: 'notices.v1',
      target: { kind: 'notices', noticeIds: [id(102)] },
    });
    expect(await screen.findByText('Ravi mentioned you')).toBeOnTheScreen();
    await screen.unmount();
  });

  it('shows a match invitation in its own words, and a tap opens Talk where the card is, not the room', async () => {
    const server = setup([]);
    await mount();
    await server.firstRead();
    await server.arrive([invite(4, { room: { roomId: roomB, name: 'Moon Hours' } })]);
    expect(await screen.findByText('Matched by KnowScroll')).toBeOnTheScreen();
    expect(screen.getByText('You were matched into Moon Hours')).toBeOnTheScreen();
    // The notice holds no reason and the banner shows none.
    expect(screen.queryByText(/mentioned you/)).toBeNull();
    await fireEvent.press(screen.getByRole('button', { name: 'Open Talk to answer the invitation to Moon Hours' }));
    expect(mockPush).toHaveBeenCalledWith('/conversations');
    expect(mockPush).not.toHaveBeenCalledWith(expect.stringContaining('/rooms/'));
    expect(server.markRead).toHaveBeenCalledWith({
      version: 'notices.v1',
      target: { kind: 'notices', noticeIds: [id(104)] },
    });
    expect(screen.queryByTestId('notice-banner')).toBeNull();
    await screen.unmount();
  });

  it('keeps the two device switches apart: invites off hides only the invitation, mentions off hides only the mention', async () => {
    const off = setup([]);
    await mount({ inviteBanners: false });
    await off.firstRead();
    await off.arrive([invite(4), notice(2, { room: { roomId: roomB, name: 'Space room' } })]);
    expect(await screen.findByText('Omar mentioned you')).toBeOnTheScreen();
    expect(screen.queryByText('Matched by KnowScroll')).toBeNull();
    await screen.unmount();

    const mentionsOff = setup([]);
    await mount({ mentionBanners: false });
    await mentionsOff.firstRead();
    await mentionsOff.arrive([invite(4), notice(2, { room: { roomId: roomB, name: 'Space room' } })]);
    expect(await screen.findByText('Matched by KnowScroll')).toBeOnTheScreen();
    expect(screen.queryByText('Omar mentioned you')).toBeNull();
    await screen.unmount();
  });

  it('shows nothing when signed out', async () => {
    mockAccount = { status: 'signed_out', reason: 'none' };
    await render(<NoticeBannerHost />);
    expect(screen.queryByTestId('notice-host')).toBeNull();
  });
});
