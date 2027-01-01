import { QueryClient, onlineManager } from '@tanstack/react-query';
import { act, fireEvent, render, screen, waitFor } from '@testing-library/react-native';
import { useState, type ReactNode } from 'react';
import { AppState, Text, TextInput, type AppStateStatus } from 'react-native';
import { createAccountScopeManager, memoryStore, type AccountScope, type KeyValueStore } from '@knowscroll/client-core';
import { AccountAccessProvider, useAccountAccess } from './account-access';
import { AccountScopeProvider } from './account-scope';

/** What the person may use, over a labelled fixture `fetch`: the states before, after and without an answer. */
const account = (last: 'a' | 'b') => ({
  accountId: `0199a000-0000-7000-8000-00000000000${last}`,
  universeId: `0199a000-0000-7000-8000-0000000000a${last}`,
  privacyEpoch: 1,
  email: `${last}@access.test`,
});
const json = (status: number, body: unknown) =>
  new Response(JSON.stringify(body), { status, headers: { 'content-type': 'application/json' } });
const answer = (features: Record<string, string>) =>
  json(200, { version: 'account-access.v1', admin: false, features });

/** What stays on the device when the app is closed without signing out: the scope never ended, so nothing was purged. */
function copyOf(store: KeyValueStore): KeyValueStore {
  const copy = memoryStore();
  for (const key of store.keys()) copy.setItem(key, store.getItem(key) ?? '');
  return copy;
}

function Told() {
  const access = useAccountAccess();
  return (
    <>
      <Text testID="told">{access.status === 'known' ? JSON.stringify(access.features) : access.status}</Text>
      {access.status === 'failed' ? <Text onPress={access.askAgain}>again</Text> : null}
    </>
  );
}

/** A part of Talk that somebody is writing in: it is there only while the answer says so. */
function Draft() {
  const access = useAccountAccess();
  const [text, setText] = useState('');
  if (access.status !== 'known' || access.features.talk !== 'on') return null;
  return <TextInput accessibilityLabel="draft" value={text} onChangeText={setText} />;
}

async function mount(
  store: KeyValueStore,
  asks: () => Promise<Response>,
  who: 'a' | 'b' | 'unreached' = 'a',
  children?: ReactNode,
) {
  const session = { who };
  const manager = createAccountScopeManager({
    baseUrl: 'https://api.access.test',
    platform: 'web',
    store,
    newQueryClient: () => new QueryClient({ defaultOptions: { queries: { gcTime: Infinity, retry: false } } }),
    fetch: (request: Request) => {
      const { pathname } = new URL(request.url);
      if (pathname === '/v1/account/access') return asks();
      if (pathname === '/auth/session' && session.who === 'unreached')
        return Promise.reject(new TypeError('no network'));
      if (pathname === '/auth/session')
        return Promise.resolve(
          json(200, {
            account: account(session.who as 'a' | 'b'),
            client: 'web',
            expiresAt: '2027-11-18T00:00:00.000Z',
          }),
        );
      if (pathname === '/auth/sign-out') return Promise.resolve(json(200, { signedOut: true }));
      return Promise.resolve(json(404, {}));
    },
  });
  await render(
    <AccountScopeProvider manager={manager}>
      <AccountAccessProvider store={store}>
        <Told />
        {children}
      </AccountAccessProvider>
    </AccountScopeProvider>,
  );
  return Object.assign(manager, { session });
}
const told = () => screen.getByTestId('told').props['children'] as string;

describe('what the person may use', () => {
  afterEach(() => {
    jest.restoreAllMocks();
    jest.useRealTimers();
  });

  it('is unknown until the server answers, and a feature the answer does not name is on', async () => {
    let give!: (response: Response) => void;
    await mount(memoryStore(), () => new Promise((resolve) => (give = resolve)));
    await waitFor(() => expect(told()).toBe('unknown'));
    await act(() => give(answer({ talk: 'coming', rooms: 'hidden' })));
    await waitFor(() => expect(told()).not.toBe('unknown'));
    expect(JSON.parse(told())).toEqual({
      reels: 'on',
      universe: 'on',
      talk: 'coming',
      threads: 'on',
      rooms: 'hidden',
    });
  });

  it('is never "on" when the first answer fails, and can be asked for again', async () => {
    const asks = jest.fn(() => Promise.resolve(json(503, {})));
    await mount(memoryStore(), asks);
    await waitFor(() => expect(told()).toBe('failed'));
    asks.mockImplementation(() => Promise.resolve(answer({ talk: 'hidden' })));
    await fireEvent.press(screen.getByText('again'));
    await waitFor(() => expect(JSON.parse(told())).toMatchObject({ talk: 'hidden', reels: 'on' }));
  });

  it('starts from the last answer of that account when the server cannot be asked', async () => {
    const store = memoryStore();
    await mount(store, () => Promise.resolve(answer({ talk: 'coming' })));
    await waitFor(() => expect(JSON.parse(told())).toMatchObject({ talk: 'coming' }));
    const kept = copyOf(store);
    await screen.unmount();
    await mount(kept, () => Promise.resolve(json(503, {})));
    await waitFor(() => expect(JSON.parse(told())).toMatchObject({ talk: 'coming' }));
  });

  it('never gives one account the answer of another', async () => {
    const store = memoryStore();
    await mount(store, () => Promise.resolve(answer({ talk: 'coming' })));
    await waitFor(() => expect(told()).toContain('coming'));
    const kept = copyOf(store);
    await screen.unmount();
    await mount(kept, () => Promise.resolve(json(503, {})), 'b');
    await waitFor(() => expect(told()).toBe('failed'));
  });

  it('starts from the last answer on the device when not even the session can be read', async () => {
    const store = memoryStore();
    await mount(store, () => Promise.resolve(answer({ talk: 'hidden', universe: 'hidden' })));
    await waitFor(() => expect(told()).toContain('hidden'));
    const before = told();
    const left = copyOf(store);
    await screen.unmount();
    await mount(left, () => Promise.resolve(json(503, {})), 'unreached');
    expect(told()).toBe(before);
  });

  it('knows nothing when the session cannot be read and there was never an answer, and asks again', async () => {
    const manager = await mount(memoryStore(), () => Promise.resolve(answer({ talk: 'hidden' })), 'unreached');
    await waitFor(() => expect(told()).toBe('failed'));
    manager.session.who = 'a';
    await fireEvent.press(screen.getByText('again'));
    await waitFor(() => expect(told()).toContain('hidden'));
  });

  // The server was away at the first start: nobody presses anything, and a page without "Try again" must recover too.
  it.each<[string, (front: (state: AppStateStatus) => void) => void | Promise<void>]>([
    ['on a reconnect', () => act(() => (onlineManager.setOnline(false), onlineManager.setOnline(true)))],
    ['when the app comes to the front', (front) => act(() => front('active'))],
    ['after a while', () => act(() => void jest.advanceTimersByTime(30_000))],
  ])('asks for the session again by itself %s', async (_, comesBack) => {
    jest.useFakeTimers();
    const listeners: ((state: AppStateStatus) => void)[] = [];
    jest.spyOn(AppState, 'addEventListener').mockImplementation((__, listener) => {
      listeners.push(listener);
      return { remove: () => undefined };
    });
    const manager = await mount(memoryStore(), () => Promise.resolve(answer({ talk: 'hidden' })), 'unreached');
    await waitFor(() => expect(told()).toBe('failed'));
    manager.session.who = 'a';
    await comesBack((state) => listeners.forEach((listener) => listener(state)));
    await waitFor(() => expect(told()).toContain('hidden'));
  });

  it('forgets the last answer on the device at sign-out, and for an account that has none yet', async () => {
    const store = memoryStore();
    const first = await mount(store, () => Promise.resolve(answer({ talk: 'hidden' })));
    await waitFor(() => expect(store.keys().filter((key) => key.includes('access'))).toHaveLength(2));
    const left = copyOf(store);
    await act(async () => void (await first.signOut()));
    expect(store.keys().filter((key) => key.includes('access'))).toEqual([]);
    await screen.unmount();
    await mount(left, () => Promise.resolve(json(503, {})), 'b');
    await waitFor(() => expect(told()).toBe('failed'));
    expect(left.getItem('ks.scope.last.access')).toBeNull();
  });

  it('does not show a feature that the app did not know at the last answer, and keeps one whose switch is gone', async () => {
    const store = memoryStore();
    // The server has taken the switch of Talk away: everybody has Talk, now and at the next start.
    await mount(store, () => Promise.resolve(answer({ reels: 'on', universe: 'on', threads: 'on', rooms: 'on' })));
    await waitFor(() => expect(told()).not.toBe('unknown'));
    const left = copyOf(store);
    await screen.unmount();
    await mount(left, () => new Promise(() => undefined));
    await waitFor(() => expect(JSON.parse(told())).toMatchObject({ talk: 'on' }));
    // An answer that an older version of the app kept, before there were rooms.
    const older = copyOf(left);
    for (const key of older.keys().filter((name) => name.endsWith('access')))
      older.setItem(key, (older.getItem(key) ?? '').replace(',"rooms":"on"', ''));
    await screen.unmount();
    await mount(older, () => new Promise(() => undefined));
    await waitFor(() => expect(JSON.parse(told())).toMatchObject({ talk: 'on', rooms: 'hidden' }));
  });

  it('keeps the last answer, and what is open and being written, while later reads fail, until there is an answer again', async () => {
    const asks = jest.fn(() => Promise.resolve(answer({ talk: 'on', rooms: 'coming' })));
    const manager = await mount(memoryStore(), asks, 'a', <Draft />);
    await waitFor(() => expect(screen.queryByLabelText('draft')).not.toBeNull());
    await fireEvent.changeText(screen.getByLabelText('draft'), 'half a sentence');
    const before = told();
    const { scope } = manager.getState() as { scope: AccountScope };
    // A reconnect of the hint socket marks every read of the scope as old (`account-scope-socket.ts`).
    const reconnect = () => act(() => scope.queryClient.invalidateQueries());

    asks.mockImplementation(() => Promise.resolve(json(503, {})));
    for (let failed = 1; failed <= 3; failed += 1) {
      await reconnect();
      expect(asks).toHaveBeenCalledTimes(1 + failed);
      expect(told()).toBe(before);
      expect(screen.getByLabelText('draft')).toHaveDisplayValue('half a sentence');
    }
    asks.mockImplementation(() => Promise.resolve(answer({ talk: 'on', rooms: 'on' })));
    await reconnect();
    await waitFor(() => expect(JSON.parse(told())).toMatchObject({ talk: 'on', rooms: 'on' }));
    expect(screen.getByLabelText('draft')).toHaveDisplayValue('half a sentence');
  });

  it('is asked again when the app comes to the front', async () => {
    const listeners: ((state: AppStateStatus) => void)[] = [];
    jest.spyOn(AppState, 'addEventListener').mockImplementation((_, listener) => {
      listeners.push(listener);
      return { remove: () => undefined };
    });
    const asks = jest.fn(() => Promise.resolve(answer({ talk: 'coming' })));
    await mount(memoryStore(), asks);
    await waitFor(() => expect(told()).toContain('coming'));
    asks.mockImplementation(() => Promise.resolve(answer({})));
    await act(() => listeners.forEach((listener) => listener('active')));
    await waitFor(() => expect(told()).not.toContain('coming'));
  });
});
