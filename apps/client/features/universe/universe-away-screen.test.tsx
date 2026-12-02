import type * as React from 'react';
import type * as FakeGpu from './space/fake-space-gpu';
import type * as SceneCore from '@knowscroll/scene-core';
import { type EffectCallback } from 'react';
import { act, fireEvent, render, screen, waitFor } from '@testing-library/react-native';
import { AppState } from 'react-native';
import type { AccountScope } from '@knowscroll/client-core';
import { DisplayProvider } from '@knowscroll/ui';
import { DevicePreferencesProvider } from '../../providers/device-preferences';
import { defaultDevicePreferences } from '../account/device-preferences';
import { UniverseScreen } from './universe-screen';
import { resetFakeGpu } from './space/fake-space-gpu';
import { saveUniverseMemory } from './universe-memory';
import { universeHarness } from './universe.fixture';

/**
 * "While you were away" through the whole screen: a stored `seenAt` two weeks or more old, the sky's quiet stars and the new
 * look's switch. Only here can the card's failure mode show, which is never appearing: it is read from the storage the
 * session leaves alone until its first map has restored.
 */

/** The one planet whose world cannot be drawn in these tests (the fixture's CI planet 2 has this seed). */
const mockRefusedSeed = 'b'.repeat(32);
jest.mock('@knowscroll/scene-core', () => {
  const actual = jest.requireActual<typeof SceneCore>('@knowscroll/scene-core');
  return {
    ...actual,
    buildGlobe: (spec: Parameters<typeof actual.buildGlobe>[0]) => {
      if (mockRefuse && spec.seed === mockRefusedSeed) throw new Error('world_refused');
      return actual.buildGlobe(spec);
    },
  };
});
let mockRefuse = false;
jest.mock('../../platform/device-preferences-store', () => ({
  devicePreferencesStore: { read: () => null, write: () => undefined },
}));
let mockScope: AccountScope;
jest.mock('../../platform/command-id', () => {
  let next = 30000;
  return { newCommandId: () => `0199a000-0000-7000-8000-${(next++).toString(16).padStart(12, '0')}` };
});
jest.mock('./space/space-canvas', () => ({
  SpaceCanvas: jest.requireActual<typeof FakeGpu>('./space/fake-space-gpu').fakeGpu.Canvas,
}));
jest.mock('./space/load-space-renderer', () => ({
  loadSpaceRenderer: () => jest.requireActual<typeof FakeGpu>('./space/fake-space-gpu').fakeGpu.load(),
  loadFirstOpenRenderer: () => () => jest.requireActual<typeof FakeGpu>('./space/fake-space-gpu').fakeGpu.load(),
}));
jest.mock('./voyage/voyage-loader', () => ({
  loadVoyageRenderer: () => () => jest.requireActual<typeof FakeGpu>('./space/fake-space-gpu').fakeGpu.load(),
}));
jest.mock('../../providers/account-scope', () => ({
  useAccountScope: () => ({ state: { status: 'signed_in', scope: mockScope } }),
  useAccountInitial: () => 'F',
}));
jest.mock('expo-router', () => {
  const { useEffect } = jest.requireActual<typeof React>('react');
  return {
    useFocusEffect: (effect: EffectCallback) => useEffect(effect, [effect]),
    useIsFocused: () => true,
    useRouter: () => ({ navigate: jest.fn(), push: jest.fn(), canGoBack: () => false }),
    useLocalSearchParams: () => ({}),
  };
});
jest.mock('expo-status-bar', () => ({ setStatusBarStyle: jest.fn() }));
beforeEach(() => {
  mockRefuse = false;
  resetFakeGpu();
  Object.defineProperty(AppState, 'currentState', { value: 'active', configurable: true });
});

/** Whether the screen last made had the new look: it names a system a star (D1, 30 November), the old look keeps its word. */
let newLook = false;
const screenWith = (trial: boolean) => {
  newLook = trial;
  return (
    <DevicePreferencesProvider initial={{ ...defaultDevicePreferences, universeTrial: trial }}>
      <DisplayProvider value={{ width: 390, textScale: 1, reducedMotion: true }}>
        <UniverseScreen />
      </DisplayProvider>
    </DevicePreferencesProvider>
  );
};

const DAY = 24 * 60 * 60 * 1000;
const system = () => ({ name: `CI system 0, a ${newLook ? 'star' : 'system'}` });
const CARD = 'universe-away-card';

/** A harness whose first system is quiet and whose stored view says the Universe was last on show `days` ago, at that system. */
function returning(days: number, options: { quiet?: boolean } = {}) {
  const harness = universeHarness();
  const system = harness.world.descriptors.find((descriptor) => descriptor.kind === 'system')!;
  if (options.quiet !== false) system.activity = { availability: 'available', state: 'quiet' };
  saveUniverseMemory(harness.scope, {
    focusId: null,
    landed: false,
    frame: { x: 0, y: 0, scale: 1 },
    lately: false,
    simple: false,
    lastPlace: { id: system.objectId, label: system.label, kind: 'system' },
    seenAt: Date.now() - days * DAY,
  });
  return harness;
}

async function open(trial: boolean, harness: ReturnType<typeof universeHarness>) {
  mockScope = harness.scope;
  const view = await render(screenWith(trial));
  await waitFor(() => expect(screen.getByRole('button', system())).toBeOnTheScreen());
  return {
    close: async () => {
      await act(() => harness.scope.end());
      await view.unmount();
    },
  };
}

describe('While you were away', () => {
  it('greets a return after three weeks with the quiet stars, and "Carry on where I was" goes to where the ship last landed', async () => {
    const { close } = await open(true, returning(21));
    await waitFor(() => expect(screen.getByTestId(CARD)).toBeOnTheScreen());
    expect(screen.getByText('While you were away')).toBeOnTheScreen();
    expect(screen.getByTestId('universe-away-title')).toHaveTextContent('It has been three weeks');
    expect(screen.getByTestId('universe-away-line')).toHaveTextContent('CI system 0 is quiet now');
    expect(screen.getByText('Its light is calm, not gone')).toBeOnTheScreen();
    await fireEvent.press(screen.getByRole('button', { name: 'Carry on where I was' }));
    expect(screen.getByRole('header', { name: 'CI system 0' })).toBeOnTheScreen();
    expect(screen.queryByTestId(CARD)).toBeNull();
    await close();
  });

  it('is put away by Close and is not offered again for that return, on this device', async () => {
    const harness = returning(30);
    const first = await open(true, harness);
    await waitFor(() => expect(screen.getByTestId(CARD)).toBeOnTheScreen());
    await fireEvent.press(screen.getByTestId('universe-away-close'));
    expect(screen.queryByTestId(CARD)).toBeNull();
    // The "Return to" chip is still there for the person who wants to go back.
    expect(screen.getByRole('button', { name: 'Return to CI system 0' })).toBeOnTheScreen();
    await screen.unmount();
    mockScope = harness.scope;
    await render(screenWith(true));
    await waitFor(() => expect(screen.getByRole('button', system())).toBeOnTheScreen());
    expect(screen.queryByTestId(CARD)).toBeNull();
    await first.close();
  });

  it('is not shown before two weeks, though three days frame everything', async () => {
    const { close } = await open(true, returning(13));
    expect(screen.getByText('Everything is where you left it.')).toBeOnTheScreen();
    expect(screen.queryByTestId(CARD)).toBeNull();
    await close();
  });

  it('has no card when no star is quiet: there is nothing true to add to how long it has been', async () => {
    const { close } = await open(true, returning(21, { quiet: false }));
    expect(screen.queryByTestId(CARD)).toBeNull();
    await close();
  });

  it('is the new look’s only: with the switch off nothing is shown and nothing is written for it', async () => {
    const harness = returning(21);
    const { close } = await open(false, harness);
    expect(screen.queryByTestId(CARD)).toBeNull();
    expect(harness.store.keys().filter((key) => key.includes('universe.away'))).toEqual([]);
    await close();
  });

  it('leaves for good when the person goes into a star by hand', async () => {
    const { close } = await open(true, returning(21));
    await waitFor(() => expect(screen.getByTestId(CARD)).toBeOnTheScreen());
    await fireEvent.press(screen.getByRole('button', system()));
    expect(screen.queryByTestId(CARD)).toBeNull();
    await fireEvent.press(screen.getByRole('button', { name: 'Back to Your universe' }));
    expect(screen.queryByTestId(CARD)).toBeNull();
    await close();
  });
});
