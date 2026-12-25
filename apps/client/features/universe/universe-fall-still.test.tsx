import type * as React from 'react';
import type * as FakeGpu from './space/fake-space-gpu';
import type * as FallStage from './voyage/galaxy/galaxy-fall-stage';
import type * as OuterStopModule from './voyage/outer/outer-stop';
import { readFileSync } from 'node:fs';
import { type EffectCallback } from 'react';
import { act, fireEvent, render, screen, waitFor } from '@testing-library/react-native';
import { AppState, Platform } from 'react-native';
import type { AccountScope } from '@knowscroll/client-core';
import { DisplayProvider } from '@knowscroll/ui';
import { DevicePreferencesProvider } from '../../providers/device-preferences';
import { defaultDevicePreferences } from '../account/device-preferences';
import { resetFakeGpu } from './space/fake-space-gpu';
import { fixtureId, universeHarness } from './universe.fixture';
import { UniverseScreen } from './universe-screen';
// Loaded with this file, so that the first case's limit does not pay for it.
import './voyage/galaxy/galaxy-fall-stage';
import type { VoyageControl } from './voyage/voyage-control';

/**
 * The fall into a black hole under reduced motion (#928), through the real screen, stage and controller. No loop runs
 * there: a frame is drawn only when something asks for one, and the fall begins from a frame it has been told of. This test
 * draws none itself: the stand-in driver below only does, after a frame the stage asked for, what the real one does.
 */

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
/** The stop of the last frame drawn. */
let mockStop: string | undefined;
jest.mock('./voyage/voyage-loader', () => ({
  loadVoyageRenderer: (control: VoyageControl) => async () => {
    const gpu = await jest.requireActual<typeof FakeGpu>('./space/fake-space-gpu').fakeGpu.load();
    return {
      createSpaceRenderer: (...made: Parameters<typeof gpu.createSpaceRenderer>) => {
        const renderer = gpu.createSpaceRenderer(...made);
        const draw = renderer.draw.bind(renderer);
        renderer.draw = (t: number) => {
          draw(t);
          // As `voyage-driver.ts` after a frame: the fall is told where the black hole stands, at a galaxy's stop.
          const { stop, systemId } = control.target;
          mockStop = stop;
          control.galaxyFall?.drawn(
            t,
            stop === 'galaxy'
              ? {
                  systemId: systemId!,
                  name: 'CI galaxy',
                  x: 195,
                  y: 380,
                  radiusPx: 62,
                  visible: true,
                  nameShare: 0,
                  disc: { axisX: 0, axisY: -1, axisLength: 0.8 },
                }
              : null,
          );
        };
        return renderer;
      },
    };
  },
}));
/** The fall's code, which Jest cannot import on demand: the module itself, held back where a test asks. */
let mockHold = false;
let mockArrive: () => void = () => undefined;
jest.mock('./voyage/galaxy/fetch-galaxy-fall', () => ({
  fetchGalaxyFallStage: async () => {
    if (mockHold) await new Promise<void>((resolve) => (mockArrive = resolve));
    return jest.requireActual<typeof FallStage>('./voyage/galaxy/galaxy-fall-stage').GalaxyFallStage;
  },
}));
/** The screen's outer stop, so a test can go to a cluster and to a black hole as the rail and a tap do. */
let mockOuter: OuterStopModule.OuterStop | undefined;
jest.mock('./voyage/outer/outer-stop', () => {
  const actual = jest.requireActual<typeof OuterStopModule>('./voyage/outer/outer-stop');
  return { ...actual, createOuterStop: () => (mockOuter = actual.createOuterStop()) };
});
jest.mock('./crossing/crossing-stage', () => ({ CrossingStage: () => null }));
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

/*
 * The screen gives the stage the fall's door on the web only, and runs here on the native preset. So the platform says web
 * to the one line of the screen that hands the door down, found by what it says, and stays native for everything else.
 */
const platform = Platform.OS;
const screenLines = readFileSync(require.resolve('./universe-screen'), 'utf8').split('\n');
const handsDownTheDoor = (frame: string): boolean => {
  const at = /universe-screen\.tsx:(\d+):/.exec(frame);
  return at !== null && screenLines[Number(at[1]) - 1]!.includes(': fallDoor}');
};
beforeEach(() => {
  resetFakeGpu();
  mockStop = undefined;
  Object.defineProperty(AppState, 'currentState', { value: 'active', configurable: true });
  Object.defineProperty(Platform, 'OS', {
    configurable: true,
    get: () => (handsDownTheDoor(new Error().stack?.split('\n')[2] ?? '') ? 'web' : platform),
  });
});
afterEach(() => Object.defineProperty(Platform, 'OS', { configurable: true, get: () => platform }));

/** The person's own Universe with one galaxy, gone to as far as its black hole. */
async function atBlackHole() {
  // If the screen is rewritten so that this finds nothing, say so here, and not as a missing "Fall in".
  expect(screenLines.filter((line) => line.includes(': fallDoor}'))).toHaveLength(1);
  const harness = universeHarness();
  const { groups } = harness.world;
  groups.superclusters.push({ id: fixtureId(700), name: 'CI supercluster' });
  groups.clusters.push({ id: fixtureId(701), name: 'CI cluster', superclusterId: fixtureId(700) });
  groups.stars.push({ systemId: fixtureId(10), clusterId: fixtureId(701) });
  groups.galaxies.push({ systemId: fixtureId(10), formedAt: '2026-12-01T10:00:00.000Z' });
  mockScope = harness.scope;
  const view = await render(
    <DevicePreferencesProvider initial={{ ...defaultDevicePreferences, universeTrial: true }}>
      <DisplayProvider value={{ width: 390, textScale: 1, reducedMotion: true }}>
        <UniverseScreen />
      </DisplayProvider>
    </DevicePreferencesProvider>,
  );
  await waitFor(() => expect(mockOuter!.getState().groupsOn).toBe(true));
  await act(() => mockOuter!.enterGroup({ level: 'cluster', id: fixtureId(701) }));
  await fireEvent.press(await screen.findByRole('button', { name: 'CI system 0, a star' }));
  await waitFor(() => expect(mockStop).toBe('galaxy'));
  await act(() => mockOuter!.enterHeart());
  await screen.findByTestId('galaxy-hole-card');
  return {
    close: async () => {
      await act(() => harness.scope.end());
      await view.unmount();
    },
  };
}

/** "Fall in" at the card begins the fall, and its Leave comes back out to the galaxy. */
async function fallsInAndLeaves() {
  await fireEvent.press(await screen.findByTestId('galaxy-fall-in'));
  await fireEvent.press(await screen.findByTestId('galaxy-fall-leave'));
  await waitFor(() => expect(screen.queryByTestId('galaxy-fall')).toBeNull());
  expect(mockOuter!.getState().heart).toBe(false);
}

describe('the fall under reduced motion', () => {
  it('begins from the card and can be left, its code there before the black hole', async () => {
    mockHold = false;
    const { close } = await atBlackHole();
    await fallsInAndLeaves();
    await close();
    // A whole screen, gone through to the black hole: a limit of its own on a loaded machine.
  }, 20_000);

  it('begins from the card and can be left, its code arriving while the card is open', async () => {
    mockHold = true;
    const { close } = await atBlackHole();
    expect(screen.queryByTestId('galaxy-fall-in')).toBeNull();
    await act(() => mockArrive());
    await fallsInAndLeaves();
    await close();
  }, 20_000);
});
