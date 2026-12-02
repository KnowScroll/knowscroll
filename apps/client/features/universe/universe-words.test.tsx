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
import { universeHarness } from './universe.fixture';
import { clearNote, homeNoteAsked, LATELY_NOTE, requestHomeNote, resetNotes } from './universe-note';

/**
 * The new look's words (Round 7.3, MV 2.3 and 2.6): the note line (Lately, "Home."), and the ship's sheet. Each is the
 * new look's only, so each has the same walk with the switch off, where nothing may appear.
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

const system = () => ({ name: `CI system 0, a ${newLook ? 'star' : 'system'}` });
const PLANET = { name: 'CI planet 2, a planet' } as const;

async function open(trial: boolean, harness = universeHarness()) {
  mockScope = harness.scope;
  const view = await render(screenWith(trial));
  await waitFor(() => expect(screen.getByRole('button', system())).toBeOnTheScreen());
  return {
    harness,
    close: async () => {
      await act(() => harness.scope.end());
      await view.unmount();
    },
  };
}

beforeEach(() => resetNotes());

const note = () => screen.queryByTestId('universe-note');
const noteLine = () => screen.queryByTestId('universe-note-line', { includeHiddenElements: true });

describe('the note line: Lately', () => {
  it('says what Lately does when it is turned on, in a live region that was already there, and nothing when it is turned off', async () => {
    const { close } = await open(true);
    expect(noteLine()).toHaveProp('aria-live', 'polite');
    expect(note()).toBeNull();
    await fireEvent.press(screen.getByRole('togglebutton', { name: 'Lately' }));
    expect(note()).toHaveTextContent(LATELY_NOTE);
    await act(() => {
      clearNote();
    });
    await fireEvent.press(screen.getByRole('togglebutton', { name: 'Lately' }));
    expect(note()).toBeNull();
    await fireEvent.press(screen.getByRole('togglebutton', { name: 'Lately' }));
    expect(note()).toHaveTextContent(LATELY_NOTE);
    await close();
  });

  it('has no note line at all with the switch off', async () => {
    const { close } = await open(false);
    await fireEvent.press(screen.getByRole('togglebutton', { name: 'Lately' }));
    expect(noteLine()).toBeNull();
    expect(note()).toBeNull();
    await close();
  });
});

describe('the note line: coming home from a friend’s Universe', () => {
  it('says where you last landed, once, when the film home asks for it', async () => {
    const { close } = await open(true);
    await fireEvent.press(screen.getByRole('button', system()));
    await fireEvent.press(screen.getByRole('button', { name: 'Back to Your universe' }));
    expect(note()).toBeNull();
    await act(() => {
      requestHomeNote();
    });
    expect(note()).toHaveTextContent('Home. You last landed at CI system 0.');
    expect(homeNoteAsked()).toBe(false);
    await close();
  });

  it('says it when the Universe mounts after the film home has asked, as it does after Leave: the session keeps the place', async () => {
    const harness = universeHarness();
    mockScope = harness.scope;
    const first = await render(screenWith(true));
    await waitFor(() => expect(screen.getByRole('button', system())).toBeOnTheScreen());
    await fireEvent.press(screen.getByRole('button', system()));
    // The screen goes (the visit is pushed over it), the account does not.
    await first.unmount();
    requestHomeNote();
    const second = await render(screenWith(true));
    await waitFor(() => expect(note()).toHaveTextContent('Home. You last landed at CI system 0.'));
    expect(homeNoteAsked()).toBe(false);
    await act(() => harness.scope.end());
    await second.unmount();
  });

  it('says nothing when the ship has not landed anywhere yet', async () => {
    const { close } = await open(true);
    await act(() => {
      requestHomeNote();
    });
    expect(note()).toBeNull();
    expect(homeNoteAsked()).toBe(false);
    await close();
  });

  it('is not asked of the old look, which has no film home and no line', async () => {
    const { close } = await open(false);
    await fireEvent.press(screen.getByRole('button', system()));
    await fireEvent.press(screen.getByRole('button', { name: 'Back to Universe' }));
    await act(() => {
      requestHomeNote();
    });
    expect(note()).toBeNull();
    expect(noteLine()).toBeNull();
    await close();
  });
});

interface Touch {
  readonly id: number;
  readonly x: number;
  readonly y: number;
}
function touchEvent(down: readonly Touch[]) {
  const touchBank: object[] = [];
  for (const touch of down)
    touchBank[touch.id] = {
      touchActive: true,
      startPageX: touch.x,
      startPageY: touch.y,
      startTimeStamp: 16,
      currentPageX: touch.x,
      currentPageY: touch.y,
      currentTimeStamp: 16,
      previousPageX: touch.x,
      previousPageY: touch.y,
      previousTimeStamp: 16,
    };
  return {
    nativeEvent: {
      touches: down.map((touch) => ({ identifier: String(touch.id), pageX: touch.x, pageY: touch.y })),
      changedTouches: [],
      pageX: down[0]?.x ?? 0,
      pageY: down[0]?.y ?? 0,
    },
    touchHistory: {
      touchBank,
      numberActiveTouches: down.length,
      indexOfSingleActiveTouch: down.length === 1 ? down[0]!.id : -1,
      mostRecentTimeStamp: 16,
    },
  };
}
/**
 * A touch that takes the parked ship (the middle of a 390 x 640 stage, 0.675 of the way down) and lifts without moving.
 * The stage's responder takes touches by capture, so the handlers are called as the responder system calls them: a fired
 * event would be refused by the library, which asks the stage whether it wants a touch that begins on it.
 */
const tapShip = async () => {
  const stage = screen.getByTestId('voyage-stage');
  const handlers = stage.props as Record<string, (event: unknown) => unknown>;
  const ship = { id: 0, x: 195, y: 640 * 0.675 };
  await act(() => {
    handlers['onResponderGrant']!(touchEvent([ship]));
    handlers['onResponderEnd']!(touchEvent([]));
    handlers['onResponderRelease']!(touchEvent([]));
  });
};

describe('a tap on the ship', () => {
  it('opens "Your ship", which says it has not landed anywhere yet and offers nothing to go back to', async () => {
    const { close } = await open(true);
    expect(screen.queryByTestId('universe-ship-sheet')).toBeNull();
    await tapShip();
    expect(screen.getByTestId('universe-ship-title')).toHaveTextContent('You have not landed anywhere yet');
    expect(screen.queryByRole('button', { name: 'Go back there' })).toBeNull();
    // A second tap puts it away; so does Close.
    await tapShip();
    expect(screen.queryByTestId('universe-ship-sheet')).toBeNull();
    await tapShip();
    await fireEvent.press(screen.getByRole('button', { name: 'Close' }));
    expect(screen.queryByTestId('universe-ship-sheet')).toBeNull();
    await close();
  });

  it('says where it last landed, and "Go back there" flies to that place', async () => {
    const { close } = await open(true);
    await fireEvent.press(screen.getByRole('button', system()));
    await fireEvent.press(screen.getByRole('button', PLANET));
    await fireEvent.press(screen.getByRole('button', { name: 'Back to CI system 0' }));
    await fireEvent.press(screen.getByRole('button', { name: 'Back to Your universe' }));
    expect(screen.getByRole('header', { name: 'Your universe' })).toBeOnTheScreen();
    await tapShip();
    expect(screen.getByTestId('universe-ship-title')).toHaveTextContent('You last landed at CI planet 2');
    await fireEvent.press(screen.getByRole('button', { name: 'Go back there' }));
    expect(screen.getByRole('header', { name: 'CI planet 2' })).toBeOnTheScreen();
    expect(screen.queryByTestId('universe-ship-sheet')).toBeNull();
    await close();
  });

  it('only closes the sheet when the ship last landed where you already are', async () => {
    const { close } = await open(true);
    await fireEvent.press(screen.getByRole('button', system()));
    await tapShip();
    expect(screen.getByTestId('universe-ship-title')).toHaveTextContent('You last landed at CI system 0');
    await fireEvent.press(screen.getByRole('button', { name: 'Go back there' }));
    expect(screen.queryByTestId('universe-ship-sheet')).toBeNull();
    expect(screen.getByRole('header', { name: 'CI system 0' })).toBeOnTheScreen();
    await close();
  });

  it('is put away by a step to another place, and takes the chips’ room while it is open', async () => {
    const { close } = await open(true);
    await tapShip();
    expect(screen.queryByTestId('universe-list')).toBeNull();
    await fireEvent.press(screen.getByRole('button', system()));
    expect(screen.queryByTestId('universe-ship-sheet')).toBeNull();
    await close();
  });

  it('opens nothing with the switch off, and has no Recentre', async () => {
    const { close } = await open(false);
    expect(screen.queryByTestId('voyage-stage')).toBeNull();
    expect(screen.queryByTestId('universe-ship-sheet')).toBeNull();
    expect(screen.queryByTestId('universe-recentre')).toBeNull();
    await close();
  });
});
