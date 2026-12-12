import type * as React from 'react';
import * as Linking from 'expo-linking';
import { Platform } from 'react-native';
import { act, fireEvent, render, screen, waitFor } from '@testing-library/react-native';
import { QueryClient } from '@tanstack/react-query';
import type { AccountScope, AccountScopeState } from '@knowscroll/client-core';
import { DisplayProvider } from '@knowscroll/ui';
import { id, person } from './room-fixtures';
import { RoomLinkScreen, SignedInRoomLink } from './room-link-screen';

const mockReplace = jest.fn();
const mockNavigate = jest.fn();
jest.mock('expo-router', () => {
  const { useEffect } = jest.requireActual<typeof React>('react');
  return {
    useRouter: () => ({
      navigate: mockNavigate,
      push: jest.fn(),
      replace: mockReplace,
      canGoBack: () => false,
      back: jest.fn(),
    }),
    useFocusEffect: (effect: () => void | (() => void)) => useEffect(effect, [effect]),
  };
});
jest.mock('expo-linking', () => ({
  createURL: (route: string) => `knowscroll://${route}`,
  getInitialURL: jest.fn(() => Promise.resolve(null)),
  addEventListener: jest.fn(() => ({ remove: jest.fn() })),
}));
jest.mock('expo-status-bar', () => ({ setStatusBarStyle: jest.fn() }));
let mockAccountState: AccountScopeState = { status: 'signed_out', reason: 'none' };
jest.mock('../../providers/account-scope', () => ({
  useAccountScope: () => ({ state: mockAccountState, manager: { refresh: jest.fn() } }),
  useAccountInitial: () => undefined,
}));
jest.mock('../../platform/command-id', () => ({
  newCommandId: () => jest.requireActual<{ randomUUID: () => string }>('node:crypto').randomUUID(),
}));

const token = `ksri_${'T'.repeat(43)}`;
const roomId = id(77);
const identity = {
  kit: {
    version: 'station-kit.v1',
    palette: { ground: 'plum', accent: 'lilac', ink: 'cream' },
    emblem: { frame: 'circle', glyph: 'ringed-planet' },
    motif: 'constellation',
    motion: 'twinkle',
    cast: { explainer: 'star', skeptic: 'hourglass' },
  },
};
const available = (faces = [person(11, 'Ravi'), person(12, 'Asha')], memberCount = 3) => ({
  status: 'available',
  name: 'Sunday physics gang',
  identity,
  maker: person(10, 'Mira'),
  faces: [person(10, 'Mira'), ...faces].slice(0, 3),
  memberCount,
});
const accepted = { outcome: 'accepted', operation: 'room.link-join', roomId, joined: true };

function scopeOf(options: { resolve?: () => Promise<unknown>; join?: () => Promise<unknown> } = {}) {
  const calls: { name: string; input: Record<string, unknown> }[] = [];
  const queryClient = new QueryClient();
  const scope = {
    active: true,
    queryClient,
    queryKey: (...parts: readonly (string | number)[]) => ['scope', 'test', ...parts],
    api: {
      rooms: {
        resolveLink: (input: Record<string, unknown>) => {
          calls.push({ name: 'resolveLink', input });
          return (options.resolve ?? (() => Promise.resolve(available())))();
        },
        joinByLink: (input: Record<string, unknown>) => {
          calls.push({ name: 'joinByLink', input });
          return (options.join ?? (() => Promise.resolve(accepted)))();
        },
      },
    },
  } as unknown as AccountScope;
  return { scope, calls };
}
const wrap = (node: React.ReactNode) =>
  render(<DisplayProvider value={{ width: 390, textScale: 1, reducedMotion: true }}>{node}</DisplayProvider>);

/** The browser: a window whose address carries `hash`, so the page can take the secret out of it and see it removed. */
function inBrowser(hash: string) {
  const previousWindow = Object.getOwnPropertyDescriptor(globalThis, 'window');
  const previousOS = Object.getOwnPropertyDescriptor(Platform, 'OS');
  const location = { hash, pathname: '/rooms/join', origin: 'https://fixture.test' };
  const replaceState = jest.fn(() => {
    location.hash = '';
  });
  const listeners = new Map<string, () => void>();
  Object.defineProperty(globalThis, 'window', {
    configurable: true,
    value: {
      location,
      history: { replaceState },
      addEventListener: (name: string, listener: () => void) => listeners.set(name, listener),
      removeEventListener: (name: string) => listeners.delete(name),
    },
  });
  Object.defineProperty(Platform, 'OS', { configurable: true, value: 'web' });
  return {
    location,
    replaceState,
    listeners,
    restore() {
      if (previousWindow) Object.defineProperty(globalThis, 'window', previousWindow);
      else Reflect.deleteProperty(globalThis, 'window');
      if (previousOS) Object.defineProperty(Platform, 'OS', previousOS);
    },
  };
}

afterEach(() => {
  mockReplace.mockClear();
  mockNavigate.mockClear();
  mockAccountState = { status: 'signed_out', reason: 'none' };
});

describe('the page a room link opens (V6_P11), in a browser', () => {
  let browser: ReturnType<typeof inBrowser>;
  afterEach(async () => {
    // The page removes its listeners when it unmounts, so the window it listened on must still be there.
    await act(() => screen.unmount());
    browser.restore();
  });

  it('shows who invited the person and the room, takes the secret out of the address and joins nobody', async () => {
    browser = inBrowser(`#invite=${token}`);
    const { scope, calls } = scopeOf();
    await wrap(<SignedInRoomLink scope={scope} />);
    expect(await screen.findByText('Mira invited you')).toBeOnTheScreen();
    expect(screen.getByText('Private room')).toBeOnTheScreen();
    expect(screen.getByText('Sunday physics gang')).toBeOnTheScreen();
    expect(screen.getByText('Mira, Ravi and Asha are inside.')).toBeOnTheScreen();
    expect(
      screen.getByText('Only invited people can join. There are no AI residents in private rooms.'),
    ).toBeOnTheScreen();
    expect(
      screen.getByText('If you are not friends with Mira yet, joining also sends Mira a friend request.'),
    ).toBeOnTheScreen();
    expect(screen.getByRole('button', { name: 'Join' })).toBeOnTheScreen();
    expect(screen.getByRole('button', { name: 'Not now' })).toBeOnTheScreen();
    // The secret left the address at once, went only to the room's read, and joined nobody.
    expect(browser.replaceState).toHaveBeenCalledWith(null, '', '/rooms/join');
    expect(browser.location.hash).toBe('');
    expect(calls.map((call) => call.name)).toEqual(['resolveLink']);
    expect(calls[0]?.input).toMatchObject({ token });
    expect(screen.queryByText(new RegExp(token))).toBeNull();
  });

  it('joins and lands in the room’s # general', async () => {
    browser = inBrowser(`#invite=${token}`);
    const { scope, calls } = scopeOf();
    await wrap(<SignedInRoomLink scope={scope} />);
    await fireEvent.press(await screen.findByRole('button', { name: 'Join' }));
    await waitFor(() => expect(mockReplace).toHaveBeenCalledWith(`/rooms/${roomId}`));
    expect(calls.map((call) => call.name)).toEqual(['resolveLink', 'joinByLink']);
    expect(calls[1]?.input).toMatchObject({ token });
  });

  it('leaves with Not now and joins nothing', async () => {
    browser = inBrowser(`#invite=${token}`);
    const { scope, calls } = scopeOf();
    await wrap(<SignedInRoomLink scope={scope} />);
    await fireEvent.press(await screen.findByRole('button', { name: 'Not now' }));
    expect(calls.map((call) => call.name)).toEqual(['resolveLink']);
  });

  it.each([
    ['link_expired', 'This link has expired'],
    ['link_revoked', 'This link was turned off'],
    ['room_full', 'This room is full'],
  ])('says exactly why a real link did not let the holder in: %s', async (reason, title) => {
    browser = inBrowser(`#invite=${token}`);
    const { scope } = scopeOf({ join: () => Promise.resolve({ outcome: 'refused', commandId: id(5), reason }) });
    await wrap(<SignedInRoomLink scope={scope} />);
    await fireEvent.press(await screen.findByRole('button', { name: 'Join' }));
    expect(await screen.findByText(title)).toBeOnTheScreen();
    expect(screen.queryByRole('button', { name: 'Join' })).toBeNull();
    expect(mockReplace).not.toHaveBeenCalled();
  });

  it('says only "This link doesn’t work" for a link that cannot be used, with no reason and no room', async () => {
    browser = inBrowser(`#invite=${token}`);
    const { scope } = scopeOf({ resolve: () => Promise.resolve({ status: 'unavailable' }) });
    await wrap(<SignedInRoomLink scope={scope} />);
    expect(await screen.findByText('This link doesn’t work')).toBeOnTheScreen();
    expect(screen.queryByText(/expired|turned off|full|blocked|removed/i)).toBeNull();
    expect(screen.queryByRole('button', { name: 'Join' })).toBeNull();
  });

  it('says so when a lost answer leaves the join unconfirmed, and the next try is the same command', async () => {
    browser = inBrowser(`#invite=${token}`);
    let attempts = 0;
    const { scope, calls } = scopeOf({
      join: () => (++attempts === 1 ? Promise.reject(new TypeError('network')) : Promise.resolve(accepted)),
    });
    await wrap(<SignedInRoomLink scope={scope} />);
    await fireEvent.press(await screen.findByRole('button', { name: 'Join' }));
    expect(await screen.findByText(/Couldn’t confirm you joined/)).toBeOnTheScreen();
    await fireEvent.press(screen.getByRole('button', { name: 'Try again' }));
    await waitFor(() => expect(mockReplace).toHaveBeenCalled());
    const commands = calls.filter((call) => call.name === 'joinByLink').map((call) => call.input['commandId']);
    expect(commands[0]).toBe(commands[1]);
  });

  it('removes a wrong fragment from the address too, says it is not a room link and asks for a paste', async () => {
    browser = inBrowser('#invite=nonsense');
    const { scope, calls } = scopeOf();
    await wrap(<SignedInRoomLink scope={scope} />);
    expect(await screen.findByText('That isn’t a room link.')).toBeOnTheScreen();
    expect(browser.location.hash).toBe('');
    expect(screen.getByLabelText('Room link')).toBeOnTheScreen();
    expect(calls).toEqual([]);
  });

  it('with no fragment at all, asks the person to paste the link, and opens a pasted one', async () => {
    browser = inBrowser('');
    const { scope, calls } = scopeOf();
    await wrap(<SignedInRoomLink scope={scope} />);
    expect(browser.replaceState).not.toHaveBeenCalled();
    await fireEvent.changeText(screen.getByLabelText('Room link'), ` https://fixture.test/rooms/join#invite=${token} `);
    await fireEvent.press(screen.getByRole('button', { name: 'Check the link' }));
    expect(await screen.findByText('Mira invited you')).toBeOnTheScreen();
    expect(calls[0]?.input).toMatchObject({ token });
  });

  it('takes a link whose fragment changes while the page is open, and removes it', async () => {
    browser = inBrowser('');
    const { scope, calls } = scopeOf();
    await wrap(<SignedInRoomLink scope={scope} />);
    browser.location.hash = `#invite=${token}`;
    await act(() => browser.listeners.get('hashchange')?.());
    expect(await screen.findByText('Mira invited you')).toBeOnTheScreen();
    expect(browser.location.hash).toBe('');
    expect(calls).toHaveLength(1);
  });

  it('while signed out, discards the secret, reads nothing and asks the person to paste the link again after signing in', async () => {
    browser = inBrowser(`#invite=${token}`);
    mockAccountState = { status: 'signed_out', reason: 'none' };
    await wrap(<RoomLinkScreen />);
    expect(screen.getByText('Sign in to open this link')).toBeOnTheScreen();
    expect(screen.getByText('Sign in, then paste the link again. Opening a link joins nothing.')).toBeOnTheScreen();
    expect(browser.location.hash).toBe('');
    expect(browser.replaceState).toHaveBeenCalledWith(null, '', '/rooms/join');
  });

  it('while the account is still starting, keeps the secret in the address and says nothing yet', async () => {
    browser = inBrowser(`#invite=${token}`);
    mockAccountState = { status: 'starting' };
    await wrap(<RoomLinkScreen />);
    expect(browser.location.hash).toBe(`#invite=${token}`);
    expect(browser.replaceState).not.toHaveBeenCalled();
    expect(screen.queryByText('Sign in to open this link')).toBeNull();
  });

  it('when the account cannot be reached, discards the secret too and asks the person to paste the link again after reconnecting', async () => {
    browser = inBrowser(`#invite=${token}`);
    mockAccountState = { status: 'unavailable' };
    await wrap(<RoomLinkScreen />);
    expect(screen.getByText('Can’t reach your account')).toBeOnTheScreen();
    expect(screen.getByText('Reconnect, then paste the link again. Opening a link joins nothing.')).toBeOnTheScreen();
    expect(browser.location.hash).toBe('');
    expect(browser.replaceState).toHaveBeenCalledWith(null, '', '/rooms/join');
  });
});

describe('the page a room link opens, in the app', () => {
  it('drops the launch link once and asks for a paste, and takes a link opened while the app is running', async () => {
    const { scope, calls } = scopeOf();
    await wrap(<SignedInRoomLink scope={scope} />);
    expect(screen.getByLabelText('Room link')).toBeOnTheScreen();
    expect(calls).toEqual([]);
    const listener = jest.mocked(Linking.addEventListener).mock.calls[0]![1];
    await act(() => listener({ url: `knowscroll://rooms/join#invite=${token}` }));
    expect(await screen.findByText('Mira invited you')).toBeOnTheScreen();
    expect(calls[0]?.input).toMatchObject({ token });
  });

  it('refuses a pasted link that is not a room link, and never sends it', async () => {
    const { scope, calls } = scopeOf();
    await wrap(<SignedInRoomLink scope={scope} />);
    await fireEvent.changeText(
      screen.getByLabelText('Room link'),
      `https://fixture.test/friends/invite#invite=${token}`,
    );
    await fireEvent.press(screen.getByRole('button', { name: 'Check the link' }));
    expect(await screen.findByText('That isn’t a room link.')).toBeOnTheScreen();
    expect(calls).toEqual([]);
  });
});
