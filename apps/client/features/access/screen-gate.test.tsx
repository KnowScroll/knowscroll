import type * as React from 'react';
import { QueryClient, QueryClientProvider, onlineManager } from '@tanstack/react-query';
import { act, fireEvent, render, renderHook, screen } from '@testing-library/react-native';
import { AppState, Text, type AppStateStatus } from 'react-native';
import { DisplayProvider } from '@knowscroll/ui';
import { AccountAccessForTest, type AccountAccess } from '../../providers/account-access';
import { without } from './access.fixture';
import { gatedScreens } from './screen-gate';
import { useTabs } from './shown';

// Jest has no `import()` of its own.
jest.mock('./load-closed-screen', () => ({
  loadClosedScreen: () => Promise.resolve(jest.requireActual<object>('./coming/closed-screen')),
}));
let mockLooked = true;
let mockRecording: { policy?: { on: boolean } } = { policy: { on: true } };
const mockRefresh = jest.fn();
let mockReached = true;
const mockScroll = jest.fn<Promise<{ scroll: { assetId: string } | null }>, []>();
jest.mock('expo-router', () => {
  const { useEffect } = jest.requireActual<typeof React>('react');
  const { Text: Line } = jest.requireActual<{ Text: typeof Text }>('react-native');
  return {
    useRouter: () => ({ navigate: jest.fn(), push: jest.fn(), replace: jest.fn() }),
    useFocusEffect: (effect: () => void | (() => void)) => useEffect(effect, [effect]),
    useIsFocused: () => mockLooked,
    Redirect: ({ href }: { href: string }) => <Line>{`led to ${href}`}</Line>,
  };
});
jest.mock('expo-status-bar', () => ({ setStatusBarStyle: jest.fn() }));
jest.mock('../../providers/account-scope', () => {
  const scope = {
    queryKey: (...parts: string[]) => ['scope', ...parts],
    api: { experience: { scrollOfReel: () => mockScroll() } },
    recording: { subscribe: () => () => undefined, getState: () => mockRecording },
  };
  return {
    useAccountScopeIfPresent: () => ({
      state: mockReached ? { status: 'signed_in', scope } : { status: 'unavailable' },
      manager: { refresh: mockRefresh },
    }),
    useAccountInitial: () => undefined,
  };
});

const tabs = gatedScreens('', true);
const root = gatedScreens('', false);
const opened = jest.fn();
function RealScreen() {
  opened();
  return <Text>the real screen</Text>;
}

async function show(
  access: AccountAccess,
  { name, params }: { name: string; params?: object } = { name: 'universe' },
  layout = tabs,
  reducedMotion = true,
) {
  const queries = new QueryClient({ defaultOptions: { queries: { gcTime: Infinity, retry: false } } });
  const tree = (now: AccountAccess) => (
    <QueryClientProvider client={queries}>
      <DisplayProvider value={{ width: 360, textScale: 1, reducedMotion }}>
        <AccountAccessForTest value={now}>
          {layout({ route: { name, params }, children: <RealScreen /> })}
        </AccountAccessForTest>
      </DisplayProvider>
    </QueryClientProvider>
  );
  await render(tree(access));
  return (now: AccountAccess) => screen.rerender(tree(now));
}

beforeEach(() => {
  jest.clearAllMocks();
  mockRecording = { policy: { on: true } };
  mockReached = true;
});

describe('a screen that belongs to a feature', () => {
  it('is opened only once the server says that it is on', async () => {
    const then = await show({ status: 'unknown' });
    expect(opened).not.toHaveBeenCalled();
    await then(without({}));
    expect(screen.getByText('the real screen')).toBeOnTheScreen();
  });

  it('says that the server cannot be asked, and asks again', async () => {
    const askAgain = jest.fn();
    await show({ status: 'failed', askAgain });
    expect(screen.queryByText(/on its way|isn't here/)).toBeNull();
    await fireEvent.press(screen.getByRole('button', { name: 'Try again' }));
    expect(askAgain).toHaveBeenCalled();
    expect(opened).not.toHaveBeenCalled();
  });

  it('is a page that says so while it is coming, and opens there when it is switched on', async () => {
    const then = await show(without({ universe: 'coming' }));
    expect(await screen.findByRole('header', { name: 'Your Universe is on its way' })).toBeOnTheScreen();
    expect(opened).not.toHaveBeenCalled();
    await then(without({}));
    expect(await screen.findByText('the real screen')).toBeOnTheScreen();
    expect(screen.queryByText('Your Universe is on its way')).toBeNull();
  });

  it('does not exist while it is hidden, but somebody who had it open is led on', async () => {
    await show(without({ universe: 'hidden' }));
    expect(await screen.findByText("This page isn't here")).toBeOnTheScreen();
    await screen.unmount();
    const then = await show(without({}));
    await then(without({ universe: 'hidden' }));
    expect(await screen.findByText('led to /explore')).toBeOnTheScreen();
  });

  it('keeps the address of a room link, with its secret, until rooms are on', async () => {
    const then = await show(without({ rooms: 'coming' }), { name: 'rooms/join' }, root);
    expect(await screen.findByText('Rooms are on their way')).toBeOnTheScreen();
    expect(screen.queryByText(/^led to/)).toBeNull();
    await then(without({}));
    expect(await screen.findByText('the real screen')).toBeOnTheScreen();
  });

  it('leads back to something the person has', async () => {
    const back = async (access: AccountAccess, name: string) => {
      await show(access, { name }, root);
      const label = (await screen.findByRole('link', { name: /^Back to/ })).props['accessibilityLabel'] as string;
      await screen.unmount();
      return label;
    };
    for (const name of ['rooms', 'threads/[threadId]']) {
      const coming = { rooms: 'coming', threads: 'coming' } as const;
      expect(await back(without(coming), name)).toBe('Back to Talk');
      expect(await back(without({ ...coming, talk: 'hidden' }), name)).toBe('Back to Explore');
      expect(await back(without({ ...coming, talk: 'coming' }), name)).toBe('Back to Explore');
    }
  });

  it('promises that reading counts for the Universe only while it does', async () => {
    for (const recording of [{ policy: { on: false } }, {}]) {
      mockRecording = recording;
      await show(without({ universe: 'coming' }));
      expect(await screen.findByText('Your Universe is on its way')).toBeOnTheScreen();
      expect(screen.queryByText(/part of it/)).toBeNull();
      await screen.unmount();
    }
    mockRecording = { policy: { on: true } };
    await show(without({ universe: 'coming' }));
    expect(await screen.findByText(/What you read now will be part of it/)).toBeOnTheScreen();
  });

  it('leaves every other screen alone, whatever is known', async () => {
    await show({ status: 'unknown' }, { name: 'scroll/[assetId]' }, root);
    expect(screen.getByText('the real screen')).toBeOnTheScreen();
  });
});

describe('a Reel link without Reels', () => {
  const reel = { name: 'reel/[assetId]', params: { assetId: 'r1' } };

  it('opens the Scroll of that Reel, or says that there is no such page', async () => {
    mockScroll.mockResolvedValue({ scroll: { assetId: 's1' } });
    await show(without({ reels: 'hidden' }), reel, root);
    expect(await screen.findByText('led to /scroll/s1')).toBeOnTheScreen();
    await screen.unmount();
    mockScroll.mockResolvedValue({ scroll: null });
    await show(without({ reels: 'hidden' }), reel, root);
    expect(await screen.findByText("This page isn't here")).toBeOnTheScreen();
  });

  it('says that the server cannot be reached, not that there is no such page, and leads on once it can', async () => {
    mockReached = false;
    mockScroll.mockResolvedValue({ scroll: { assetId: 's1' } });
    const then = await show(without({ reels: 'hidden' }), reel, root);
    await fireEvent.press(await screen.findByRole('button', { name: 'Try again' }));
    expect(screen.getByText("Can't reach KnowScroll")).toBeOnTheScreen();
    expect(mockRefresh).toHaveBeenCalled();
    mockReached = true;
    await then(without({ reels: 'hidden' }));
    expect(await screen.findByText('led to /scroll/s1')).toBeOnTheScreen();
  });

  it('asks for the Scroll again by itself when the connection is lost on the way', async () => {
    mockScroll.mockRejectedValue(new TypeError('no connection'));
    await show(without({ reels: 'hidden' }), reel, root);
    expect(await screen.findByText("Can't reach KnowScroll")).toBeOnTheScreen();
    mockScroll.mockResolvedValue({ scroll: { assetId: 's1' } });
    await act(() => (onlineManager.setOnline(false), onlineManager.setOnline(true)));
    expect(await screen.findByText('led to /scroll/s1')).toBeOnTheScreen();
  });

  it('says so too when the phone is offline already, and leads on once it is not', async () => {
    mockScroll.mockResolvedValue({ scroll: { assetId: 's1' } });
    onlineManager.setOnline(false);
    await show(without({ reels: 'hidden' }), reel, root);
    expect(await screen.findByText("Can't reach KnowScroll")).toBeOnTheScreen();
    await act(() => onlineManager.setOnline(true));
    expect(await screen.findByText('led to /scroll/s1')).toBeOnTheScreen();
  });

  it('asks for the Scroll nothing behind another app, and again in front', async () => {
    jest.useFakeTimers();
    const listeners = new Set<(state: AppStateStatus) => void>();
    jest.spyOn(AppState, 'addEventListener').mockImplementation((_, listener) => {
      listeners.add(listener);
      return { remove: () => void listeners.delete(listener) };
    });
    const is = (state: AppStateStatus) => act(() => [...listeners].forEach((listener) => listener(state)));
    const pass = (ms: number) => act(() => jest.advanceTimersByTimeAsync(ms));
    mockScroll.mockRejectedValue(new TypeError('no connection'));
    await show(without({ reels: 'hidden' }), reel, root);
    await pass(30_000);
    expect(mockScroll).toHaveBeenCalledTimes(2);
    await is('background');
    await pass(300_000);
    expect(mockScroll).toHaveBeenCalledTimes(2);
    await is('active');
    await pass(1000);
    expect(mockScroll).toHaveBeenCalledTimes(3);
    await screen.unmount();
  });

  it('has a way back on the page that says Reels are coming, also when the server cannot be reached', async () => {
    mockReached = false;
    await show(without({ reels: 'coming' }), reel, root);
    expect(await screen.findByRole('link', { name: 'Back to Explore' })).toBeOnTheScreen();
  });

  it('offers the Scroll on the page that says Reels are coming, and leaves the line out when there is none', async () => {
    mockScroll.mockResolvedValue({ scroll: { assetId: 's1' } });
    await show(without({ reels: 'coming' }), reel, root);
    expect(await screen.findByRole('link', { name: 'Read the Scroll' })).toBeOnTheScreen();
    expect(screen.getByText(/also a Scroll/)).toBeOnTheScreen();
    await screen.unmount();
    mockScroll.mockRejectedValue(new Error('offline'));
    await show(without({ reels: 'coming' }), reel, root);
    expect(await screen.findByRole('link', { name: 'Back to Explore' })).toBeOnTheScreen();
    expect(screen.queryByText(/also a Scroll/)).toBeNull();
  });
});

it('has no tab of a feature in the bar while nothing is known and the server cannot be asked', async () => {
  const wrapper = ({ children }: { readonly children: React.ReactNode }) => (
    <AccountAccessForTest value={{ status: 'failed', askAgain: jest.fn() }}>{children}</AccountAccessForTest>
  );
  const { result } = await renderHook(useTabs, { wrapper });
  expect(result.current?.map(({ label }) => label)).toEqual(['Explore', 'Keep']);
});

describe('switched on and off again', () => {
  const PAGES = [
    ['universe', { name: 'universe' }, tabs],
    ['talk', { name: 'conversations' }, tabs],
    ['reels', { name: 'reel/[assetId]', params: { assetId: 'r1' } }, root],
    ['rooms', { name: 'rooms' }, root],
  ] as const;
  /** Reanimated keeps the value that is on the screen beside the style, for tests. */
  const opacity = (testID: string) =>
    (screen.getByTestId(testID).props['jestAnimatedStyle'] as { value: { opacity: number } }).value.opacity;
  const pass = (ms: number) => act(() => jest.advanceTimersByTimeAsync(ms));
  // The size that a device tells a page which is new.
  const laidOut = () =>
    fireEvent(screen.getByTestId('coming-drawing', { includeHiddenElements: true }), 'layout', {
      nativeEvent: { layout: { x: 0, y: 0, width: 360, height: 692 } },
    });
  beforeEach(() => {
    jest.useFakeTimers();
    // A display of 60 frames a second, on the same clock as the timers.
    jest
      .spyOn(globalThis, 'requestAnimationFrame')
      .mockImplementation((next) => setTimeout(() => next(Date.now()), 16) as unknown as number);
    jest
      .spyOn(globalThis, 'cancelAnimationFrame')
      .mockImplementation((request) => clearTimeout(request as unknown as NodeJS.Timeout));
  });
  afterEach(() => {
    jest.restoreAllMocks();
    jest.useRealTimers();
  });

  // 0.3 s: the words are going. 1.9 s: the light is in and the page fades. 6 s: the page had gone.
  it.each(PAGES.flatMap((page) => [300, 1900, 6000].map((ms) => [...page, ms] as const)))(
    '%s: its page is whole again (%#)',
    async (feature, route, layout, ms) => {
      mockScroll.mockResolvedValue({ scroll: null });
      const coming = without({ [feature]: 'coming' });
      const then = await show(coming, route, layout, false);
      await pass(100);
      await laidOut();
      for (let round = 0; round < 2; round += 1) {
        await then(without({}));
        await pass(ms);
        // The second time the person is at another tab when it is switched off.
        mockLooked = round === 0;
        await then(coming);
        mockLooked = true;
        await then(coming);
        await laidOut();
        await pass(3000);
        expect(screen.queryByText('the real screen')).toBeNull();
        expect(opacity(`coming-${feature}`)).toBe(1);
        expect(opacity(`coming-${feature}-words`)).toBe(1);
      }
      await then(without({}));
      await pass(3000);
      expect(screen.getByText('the real screen')).toBeOnTheScreen();
      expect(screen.queryByTestId(`coming-${feature}`)).toBeNull();
    },
  );
});
