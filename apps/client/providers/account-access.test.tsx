import { QueryClient, onlineManager } from '@tanstack/react-query';
import { act, fireEvent, render, screen, waitFor } from '@testing-library/react-native';
import { useState, type ReactNode } from 'react';
import { AppState, Text, TextInput, type AppStateStatus } from 'react-native';
import { createAccountScopeManager, memoryStore, type AccountScope, type KeyValueStore } from '@knowscroll/client-core';
import { createSecureKeyValueStore } from '../platform/secure-key-value-store';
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
  asks: (signal: AbortSignal) => Promise<Response>,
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
      if (pathname === '/v1/account/access') return asks(request.signal);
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
/** A phone as it is between two runs of the app: its encrypted items, read and written over and over by one store. */
function phone(items = new Map<string, string>()) {
  const store = createSecureKeyValueStore({
    getItem: (name) => items.get(name) ?? null,
    setItem: (name, value) => Promise.resolve(void items.set(name, value)),
    deleteItem: (name) => Promise.resolve(void items.delete(name)),
  });
  return { store, items };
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

  it('uses no answer of the account before, when the app was closed in the middle of a change of account', async () => {
    const { store, items } = phone();
    let token = 'kss_a';
    let atTheChange: Map<string, string> | undefined;
    const manager = createAccountScopeManager({
      baseUrl: 'https://api.access.test',
      platform: 'native',
      store,
      tokens: {
        read: () => Promise.resolve(token),
        // The moment the new token is on the phone: nothing after it happens when the app is closed here.
        write: (next) => {
          token = next;
          atTheChange = new Map(items);
          return Promise.resolve();
        },
        clear: () => Promise.resolve(),
      },
      fetch: (request: Request) => {
        const { pathname } = new URL(request.url);
        const session = { expiresAt: '2027-11-18T00:00:00.000Z' };
        if (pathname === '/v1/account/access') return Promise.resolve(answer({ talk: 'on' }));
        if (pathname === '/auth/session')
          return Promise.resolve(json(200, { account: account('a'), client: 'native', ...session }));
        if (pathname === '/auth/redeem')
          return Promise.resolve(
            json(200, {
              account: account('b'),
              accountCreated: false,
              replayed: false,
              session: { kind: 'bearer', token: `kss_${'b'.repeat(43)}`, ...session },
            }),
          );
        return Promise.resolve(json(404, {}));
      },
    });
    await render(
      <AccountScopeProvider manager={manager}>
        <AccountAccessProvider store={store}>
          <Told />
        </AccountAccessProvider>
      </AccountScopeProvider>,
    );
    await waitFor(() => expect(told()).toContain('"talk":"on"'));
    await act(async () => void (await store.flush()));
    await act(
      async () =>
        void (await manager.redeem({
          token: `ksl_${'b'.repeat(43)}`,
          commandId: '0199c000-0000-7000-8000-000000000001',
        })),
    );
    expect(atTheChange).toBeDefined();
    await screen.unmount();

    await mount(phone(atTheChange).store, () => Promise.resolve(json(503, {})), 'unreached');
    await waitFor(() => expect(told()).toBe('failed'));
  });

  it('takes an answer although the device has no room to keep it, and then keeps no older one', async () => {
    const full = { is: false };
    const room = memoryStore();
    const store: KeyValueStore = {
      ...room,
      setItem: (key, value) => {
        if (full.is) throw new DOMException('full', 'QuotaExceededError');
        room.setItem(key, value);
      },
    };
    const asks = jest.fn(() => Promise.resolve(answer({ talk: 'on' })));
    const manager = await mount(store, asks);
    await waitFor(() => expect(told()).toContain('"talk":"on"'));
    full.is = true;
    asks.mockImplementation(() => Promise.resolve(answer({ talk: 'hidden' })));
    const { scope } = manager.getState() as { scope: AccountScope };
    await act(() => scope.queryClient.invalidateQueries());
    await waitFor(() => expect(told()).toContain('"talk":"hidden"'));
    expect(room.keys().filter((key) => key.endsWith('access'))).toEqual([]);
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
    [
      'when the app comes to the front',
      async (front) => {
        await act(() => front('background'));
        await act(() => front('active'));
      },
    ],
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

  // A connection that is dead without saying so: the request is sent, and neither an answer nor an error comes.
  describe('while the server never answers', () => {
    const open = new Set<AbortSignal>();
    const hangs = (signal: AbortSignal) =>
      new Promise<Response>((_, reject) => {
        open.add(signal);
        signal.addEventListener('abort', () => {
          open.delete(signal);
          reject(new DOMException('Aborted', 'AbortError'));
        });
      });
    const pass = (ms: number) => act(() => jest.advanceTimersByTimeAsync(ms));
    beforeEach(() => {
      open.clear();
      jest.useFakeTimers();
    });

    it('says after 10 s that it cannot be reached, asks again by itself, and takes the answer that comes then', async () => {
      const asks = jest.fn(hangs);
      await mount(memoryStore(), asks);
      await pass(9_000);
      expect([told(), asks.mock.calls.length]).toEqual(['unknown', 1]);
      await pass(1_001);
      expect([told(), open.size]).toEqual(['failed', 0]);
      asks.mockImplementation(() => Promise.resolve(answer({ talk: 'coming' })));
      await pass(30_001);
      expect(told()).toContain('coming');
      // The limit went with the answer: nothing ends later, and what is shown stays.
      await pass(60_000);
      expect([told().includes('coming'), asks.mock.calls.length]).toEqual([true, 2]);
    });

    it('shows the answer this device kept, before the limit and after it', async () => {
      const store = memoryStore();
      await mount(store, () => Promise.resolve(answer({ talk: 'coming' })));
      await pass(0);
      expect(told()).toContain('coming');
      const left = copyOf(store);
      await screen.unmount();
      await mount(left, hangs);
      await pass(0);
      expect(told()).toContain('coming');
      await pass(15_000);
      expect(told()).toContain('coming');
    });

    it('leaves no request behind when the account goes', async () => {
      const manager = await mount(memoryStore(), hangs);
      await pass(0);
      expect(open.size).toBe(1);
      await act(async () => void (await manager.signOut()));
      expect(open.size).toBe(0);
    });
  });

  it('forgets the last answer on the device at sign-out, and uses none for an account that has none yet', async () => {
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
    // Closed without signing out, and the next start cannot read the session.
    const closed = copyOf(left);
    await screen.unmount();
    await mount(closed, () => Promise.resolve(json(503, {})), 'unreached');
    await waitFor(() => expect(told()).toBe('failed'));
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

  it.each<['a' | 'unreached', () => Promise<Response>]>([
    ['a', () => Promise.resolve(json(503, {}))],
    ['unreached', () => Promise.resolve(answer({}))],
  ])('asks nothing behind another app, and once when it is in front again (%s)', async (who, asks) => {
    jest.useFakeTimers();
    const listeners = new Set<(state: AppStateStatus) => void>();
    jest.spyOn(AppState, 'addEventListener').mockImplementation((_, listener) => {
      listeners.add(listener);
      return { remove: () => void listeners.delete(listener) };
    });
    const is = (state: AppStateStatus) => act(() => [...listeners].forEach((listener) => listener(state)));
    const asked = jest.fn(asks);
    const manager = await mount(memoryStore(), asked, who);
    await waitFor(() => expect(told()).toBe('failed'));
    const sessions = jest.spyOn(manager, 'refresh');
    const count = () => asked.mock.calls.length + sessions.mock.calls.length;

    const before = count();
    await act(() => jest.advanceTimersByTimeAsync(30_000));
    expect(count()).toBe(before + 1);
    await is('background');
    await act(() => jest.advanceTimersByTimeAsync(300_000));
    await act(() => (onlineManager.setOnline(false), onlineManager.setOnline(true)));
    expect(count()).toBe(before + 1);
    await is('active');
    await act(() => jest.advanceTimersByTimeAsync(1000));
    expect(count()).toBe(before + 2);
    await act(() => jest.advanceTimersByTimeAsync(30_000));
    expect(count()).toBe(before + 3);
  });

  // A phone that slept can hear of both in one moment.
  it.each([
    ['', false],
    [', also when it hears of both only then', true],
  ])('is asked again when the app comes to the front%s', async (_, together) => {
    const listeners: ((state: AppStateStatus) => void)[] = [];
    jest.spyOn(AppState, 'addEventListener').mockImplementation((__, listener) => {
      listeners.push(listener);
      return { remove: () => undefined };
    });
    const asks = jest.fn(() => Promise.resolve(answer({ talk: 'coming' })));
    await mount(memoryStore(), asks);
    await waitFor(() => expect(told()).toContain('coming'));
    asks.mockImplementation(() => Promise.resolve(answer({})));
    const is = (state: AppStateStatus) => listeners.forEach((listener) => listener(state));
    if (together) await act(() => (is('background'), is('active')));
    else for (const state of ['background', 'active'] as const) await act(() => is(state));
    await waitFor(() => expect(told()).not.toContain('coming'));
  });
});
