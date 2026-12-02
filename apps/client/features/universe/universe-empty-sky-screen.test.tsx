import type * as React from 'react';
import type * as FakeGpu from './space/fake-space-gpu';
import { type EffectCallback } from 'react';
import { act, fireEvent, render, screen, waitFor } from '@testing-library/react-native';
import { AppState } from 'react-native';
import { DisplayProvider } from '@knowscroll/ui';
import type { AccountScope } from '@knowscroll/client-core';
import { UniverseScreen } from './universe-screen';
import { fakeGpu, resetFakeGpu } from './space/fake-space-gpu';
import { COLLECTION_READS, universeHarness } from './universe.fixture';

/**
 * The empty universe in the new look (#811, Round 7.3), through the real screen, session, stage and overlay over a stand-in
 * for the GPU: with the switch on, an account with nothing read and no dust gets the voyage's sky with a sleeping core and
 * three sparks; every other case (the switch off, Simple drawing, no WebGL, a lost context) keeps today's empty screen.
 */
let mockTrialOn = true;
jest.mock('./universe-trial', () => ({ useUniverseTrial: () => ({ on: mockTrialOn, frameRate: false }) }));
const calm = (screenNode: React.ReactElement) => (
  <DisplayProvider value={{ width: 750, textScale: 1, reducedMotion: true }}>{screenNode}</DisplayProvider>
);
let mockScope: AccountScope;
jest.mock('../../platform/command-id', () => {
  let next = 30000;
  return { newCommandId: () => `0199a000-0000-7000-8000-${(next++).toString(16).padStart(12, '0')}` };
});
/** The Universe reads the map, and the room stations beside it: reads both, and nothing else. */
const universeRead = (path: string) =>
  path.startsWith('/v1/universe/') || path === '/v1/rooms/stations' || COLLECTION_READS.includes(path);
jest.mock('./space/space-canvas', () => ({
  SpaceCanvas: jest.requireActual<typeof FakeGpu>('./space/fake-space-gpu').fakeGpu.Canvas,
}));
jest.mock('./space/load-space-renderer', () => ({
  loadSpaceRenderer: () => jest.requireActual<typeof FakeGpu>('./space/fake-space-gpu').fakeGpu.load(),
  loadFirstOpenRenderer: () => () => jest.requireActual<typeof FakeGpu>('./space/fake-space-gpu').fakeGpu.load(),
}));
// The voyage's own driver draws with three.js: here the stage's loader is the same stand-in.
jest.mock('./voyage/voyage-loader', () => ({
  loadVoyageRenderer: () => () => jest.requireActual<typeof FakeGpu>('./space/fake-space-gpu').fakeGpu.load(),
}));
const mockNavigate = jest.fn();
jest.mock('../../providers/account-scope', () => ({
  useAccountScope: () => ({ state: { status: 'signed_in', scope: mockScope } }),
  useAccountInitial: () => 'F',
}));
jest.mock('expo-router', () => {
  const { useEffect } = jest.requireActual<typeof React>('react');
  return {
    useFocusEffect: (effect: EffectCallback) => useEffect(effect, [effect]),
    useIsFocused: () => true,
    useRouter: () => ({ navigate: mockNavigate, push: jest.fn(), canGoBack: () => false }),
    useLocalSearchParams: () => ({}),
  };
});
jest.mock('expo-status-bar', () => ({ setStatusBarStyle: jest.fn() }));

beforeEach(() => {
  resetFakeGpu();
  mockNavigate.mockReset();
  mockTrialOn = true;
  Object.defineProperty(AppState, 'currentState', { value: 'active', configurable: true });
});

const PLAIN_LINK = { name: 'Go to Explore' } as const;

/** Jest measures nothing: tell the empty sky how big its stage is, as the device would, and wait for its three sparks. */
async function skyIsUp() {
  await fireEvent(await screen.findByTestId('universe-empty-sky'), 'layout', {
    nativeEvent: { layout: { x: 0, y: 0, width: 390, height: 844 } },
  });
  await waitFor(() => expect(screen.getAllByRole('button', { name: 'A spark' })).toHaveLength(3));
}

describe('with the switch on', () => {
  it('draws the sky with a sleeping core, three sparks and the two sentences, and reads only', async () => {
    const h = universeHarness(0);
    mockScope = h.scope;
    const view = await render(calm(<UniverseScreen />));
    await skyIsUp();
    expect(screen.getByText('Your universe starts quiet.')).toBeOnTheScreen();
    expect(screen.getByText('It takes shape from what you watch and read.')).toBeOnTheScreen();
    expect(screen.queryByRole('link', PLAIN_LINK)).toBeNull();
    expect(screen.queryByTestId('universe-simple')).toBeNull();
    expect(screen.getByTestId('voyage-stage')).toBeOnTheScreen();
    // None of search, Lately and the list is offered over nothing.
    for (const name of ['Search your universe', 'Lately', 'List view'])
      expect(screen.queryByRole('button', { name })).toBeNull();
    expect(screen.getByText('Three sparks are drifting nearby: tap one.')).toBeOnTheScreen();
    expect(screen.queryByText(/stirring/i)).toBeNull();
    expect(h.calls.length).toBeGreaterThan(0);
    expect(h.calls.every(universeRead)).toBe(true);
    await act(() => h.scope.end());
    await view.unmount();
  });

  it('opens a sheet on a tap and goes to Explore on Open, with every call still a read', async () => {
    const h = universeHarness(0);
    mockScope = h.scope;
    const view = await render(calm(<UniverseScreen />));
    await skyIsUp();
    await fireEvent.press(screen.getAllByRole('button', { name: 'A spark' })[0]!);
    expect(
      screen.getByText('An invitation, not something you have. Opening it is how your universe begins.'),
    ).toBeOnTheScreen();
    expect(mockNavigate).not.toHaveBeenCalled();
    const before = h.calls.length;
    await fireEvent.press(screen.getByRole('button', { name: 'Open' }));
    expect(mockNavigate).toHaveBeenCalledWith('/explore');
    expect(h.calls.slice(before)).toEqual([]);
    expect(h.calls.every(universeRead)).toBe(true);
    await act(() => h.scope.end());
    await view.unmount();
  });

  it('keeps today’s screen when 3D cannot be drawn at all', async () => {
    fakeGpu.failToCreate = true;
    const h = universeHarness(0);
    mockScope = h.scope;
    const view = await render(calm(<UniverseScreen />));
    await screen.findByRole('link', PLAIN_LINK);
    expect(screen.getByText('Your universe starts quiet.')).toBeOnTheScreen();
    expect(screen.queryByRole('button', { name: 'A spark' })).toBeNull();
    expect(screen.queryByTestId('universe-simple')).toBeNull();
    await act(() => h.scope.end());
    await view.unmount();
  });

  it('and when the context is lost after the sky was drawn', async () => {
    const h = universeHarness(0);
    mockScope = h.scope;
    const view = await render(calm(<UniverseScreen />));
    await skyIsUp();
    await act(() => fakeGpu.loseContext());
    await screen.findByRole('link', PLAIN_LINK);
    expect(screen.queryByRole('button', { name: 'A spark' })).toBeNull();
    expect(screen.queryByTestId('universe-simple')).toBeNull();
    await act(() => h.scope.end());
    await view.unmount();
  });

  it('keeps the sky while dust gathers: the core stirs, the sparks stay, and a tap on the dust still says its sentence', async () => {
    const h = universeHarness(0, 1);
    mockScope = h.scope;
    const view = await render(calm(<UniverseScreen />));
    await skyIsUp();
    expect(screen.getByTestId('universe-empty-dust', { includeHiddenElements: true })).toBeOnTheScreen();
    expect(screen.getAllByRole('button', { name: 'A spark' })).toHaveLength(3);
    expect(screen.getByText('Your universe starts quiet.')).toBeOnTheScreen();
    // The dust is the stage's own named button, under the core, which takes no touch.
    await fireEvent.press(await screen.findByRole('button', { name: /^Dust/ }));
    expect(await screen.findByTestId('universe-dust-note')).toBeOnTheScreen();
    expect(screen.queryByText('Your universe starts quiet.')).toBeNull();
    expect(h.calls.every(universeRead)).toBe(true);
    await act(() => h.scope.end());
    await view.unmount();
  });

  it('keeps the sky up while the map is read again (the tab back in front): its core, sparks and words never blink out', async () => {
    const h = universeHarness(0);
    mockScope = h.scope;
    const view = await render(calm(<UniverseScreen />));
    await skyIsUp();
    const sky = screen.getByTestId('universe-empty-sky');
    let release!: () => void;
    h.gate(
      new Promise<void>((resolve) => {
        release = resolve;
      }),
    );
    const again = h.scope.queryClient.invalidateQueries({ queryKey: h.scope.queryKey() });
    await waitFor(() => expect(h.calls.length).toBeGreaterThan(0));
    await act(async () => {
      await Promise.resolve();
    });
    expect(screen.queryByText('Drawing…')).toBeNull();
    expect(screen.getByTestId('universe-empty-sky')).toBe(sky);
    expect(screen.getByText('Your universe starts quiet.')).toBeOnTheScreen();
    await act(async () => {
      release();
      await again;
    });
    expect(screen.getByTestId('universe-empty-sky')).toBe(sky);
    await act(() => h.scope.end());
    await view.unmount();
  });

  it('does not carry the sky over to the next account: a new scope with stars still being read shows no sleeping sky', async () => {
    const first = universeHarness(0);
    mockScope = first.scope;
    const view = await render(calm(<UniverseScreen />));
    await skyIsUp();
    // Another account (or a new privacy epoch) takes the screen, its own map still being read.
    const second = universeHarness(3);
    let release!: () => void;
    second.gate(
      new Promise<void>((resolve) => {
        release = resolve;
      }),
    );
    mockScope = second.scope;
    await view.rerender(calm(<UniverseScreen />));
    expect(screen.queryByTestId('universe-empty-sky')).toBeNull();
    expect(screen.queryByText('Your universe starts quiet.')).toBeNull();
    await act(() => {
      release();
    });
    await waitFor(() => expect(screen.getByRole('button', { name: 'CI system 0, a star' })).toBeOnTheScreen());
    expect(screen.queryByTestId('universe-empty-sky')).toBeNull();
    await act(() => first.scope.end());
    await act(() => second.scope.end());
    await view.unmount();
  });

  it('has a sleeping core, not a stirring one, while no dust gathers', async () => {
    const h = universeHarness(0);
    mockScope = h.scope;
    const view = await render(calm(<UniverseScreen />));
    await skyIsUp();
    expect(screen.queryByTestId('universe-empty-dust', { includeHiddenElements: true })).toBeNull();
    await act(() => h.scope.end());
    await view.unmount();
  });
});

describe('with the switch off', () => {
  it('is today’s empty screen, with its one link to Explore and no sky', async () => {
    mockTrialOn = false;
    const h = universeHarness(0);
    mockScope = h.scope;
    const view = await render(calm(<UniverseScreen />));
    await screen.findByRole('link', PLAIN_LINK);
    expect(screen.getByText('Your universe starts quiet.')).toBeOnTheScreen();
    expect(screen.getByText('It takes shape from what you watch and read.')).toBeOnTheScreen();
    expect(screen.queryByRole('button', { name: 'A spark' })).toBeNull();
    expect(screen.queryByTestId('voyage-stage')).toBeNull();
    expect(h.calls.every(universeRead)).toBe(true);
    await act(() => h.scope.end());
    await view.unmount();
  });
});
