import type * as React from 'react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { fireEvent, render, screen } from '@testing-library/react-native';
import { Text } from 'react-native';
import { byFeature, type FeatureName, type FeatureSight } from '@knowscroll/contracts';
import { DisplayProvider } from '@knowscroll/ui';
import { AccountAccessForTest, type AccountAccess } from '../../providers/account-access';
import { gatedScreens } from './screen-gate';

// Jest has no `import()` of its own.
jest.mock('./load-closed-screen', () => ({
  loadClosedScreen: () => Promise.resolve(jest.requireActual<object>('./coming/closed-screen')),
}));
const mockScroll = jest.fn<Promise<{ scroll: { assetId: string } | null }>, []>();
jest.mock('expo-router', () => {
  const { useEffect } = jest.requireActual<typeof React>('react');
  const { Text: Line } = jest.requireActual<{ Text: typeof Text }>('react-native');
  return {
    useRouter: () => ({ navigate: jest.fn(), push: jest.fn(), replace: jest.fn() }),
    useFocusEffect: (effect: () => void | (() => void)) => useEffect(effect, [effect]),
    useIsFocused: () => true,
    Redirect: ({ href }: { href: string }) => <Line>{`led to ${href}`}</Line>,
  };
});
jest.mock('expo-status-bar', () => ({ setStatusBarStyle: jest.fn() }));
jest.mock('../../providers/account-scope', () => {
  const scope = {
    queryKey: (...parts: string[]) => ['scope', ...parts],
    api: { experience: { scrollOfReel: () => mockScroll() } },
  };
  return {
    useAccountScopeIfPresent: () => ({ state: { status: 'signed_in', scope } }),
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
const known = (sights: Partial<Record<FeatureName, FeatureSight>>): AccountAccess => ({
  status: 'known',
  admin: false,
  features: byFeature((feature) => sights[feature] ?? 'on'),
});

async function show(
  access: AccountAccess,
  { name, params }: { name: string; params?: object } = { name: 'universe' },
  layout = tabs,
) {
  const queries = new QueryClient({ defaultOptions: { queries: { gcTime: Infinity, retry: false } } });
  const tree = (now: AccountAccess) => (
    <QueryClientProvider client={queries}>
      <DisplayProvider value={{ width: 360, textScale: 1, reducedMotion: true }}>
        <AccountAccessForTest value={now}>
          {layout({ route: { name, params }, children: <RealScreen /> })}
        </AccountAccessForTest>
      </DisplayProvider>
    </QueryClientProvider>
  );
  await render(tree(access));
  return (now: AccountAccess) => screen.rerender(tree(now));
}

beforeEach(() => jest.clearAllMocks());

describe('a screen that belongs to a feature', () => {
  it('is opened only once the server says that it is on', async () => {
    const then = await show({ status: 'unknown' });
    expect(opened).not.toHaveBeenCalled();
    await then(known({}));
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
    const then = await show(known({ universe: 'coming' }));
    expect(await screen.findByRole('header', { name: 'Your Universe is on its way' })).toBeOnTheScreen();
    expect(opened).not.toHaveBeenCalled();
    await then(known({}));
    expect(await screen.findByText('the real screen')).toBeOnTheScreen();
    expect(screen.queryByText('Your Universe is on its way')).toBeNull();
  });

  it('does not exist while it is hidden, but somebody who had it open is led on', async () => {
    await show(known({ universe: 'hidden' }));
    expect(await screen.findByText("This page isn't here")).toBeOnTheScreen();
    await screen.unmount();
    const then = await show(known({}));
    await then(known({ universe: 'hidden' }));
    expect(await screen.findByText('led to /explore')).toBeOnTheScreen();
  });

  it('keeps the address of a room link, with its secret, until rooms are on', async () => {
    const then = await show(known({ rooms: 'coming' }), { name: 'rooms/join' }, root);
    expect(await screen.findByText('Rooms are on their way')).toBeOnTheScreen();
    expect(screen.queryByText(/^led to/)).toBeNull();
    await then(known({}));
    expect(await screen.findByText('the real screen')).toBeOnTheScreen();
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
    await show(known({ reels: 'hidden' }), reel, root);
    expect(await screen.findByText('led to /scroll/s1')).toBeOnTheScreen();
    await screen.unmount();
    mockScroll.mockResolvedValue({ scroll: null });
    await show(known({ reels: 'hidden' }), reel, root);
    expect(await screen.findByText("This page isn't here")).toBeOnTheScreen();
  });

  it('offers the Scroll on the page that says Reels are coming, and leaves the line out when there is none', async () => {
    mockScroll.mockResolvedValue({ scroll: { assetId: 's1' } });
    await show(known({ reels: 'coming' }), reel, root);
    expect(await screen.findByRole('link', { name: 'Read the Scroll' })).toBeOnTheScreen();
    expect(screen.getByText(/also a Scroll/)).toBeOnTheScreen();
    await screen.unmount();
    mockScroll.mockRejectedValue(new Error('offline'));
    await show(known({ reels: 'coming' }), reel, root);
    expect(await screen.findByRole('link', { name: 'Back to Explore' })).toBeOnTheScreen();
    expect(screen.queryByText(/also a Scroll/)).toBeNull();
  });
});
