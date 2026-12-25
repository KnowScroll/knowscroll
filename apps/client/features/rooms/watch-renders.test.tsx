import { useState, type ReactNode } from 'react';
import type * as React from 'react';
import { act, render, screen } from '@testing-library/react-native';
import type { AccountScope, RoomWatchController, RoomWatchState } from '@knowscroll/client-core';
import type { WatchSessionView } from '@knowscroll/contracts';
import { DisplayProvider } from '@knowscroll/ui';
import { WatchStage } from './watch-stage';

/**
 * While people watch together the clock runs, and only what it changes is drawn: never the player. Unlike `watch.test.tsx`
 * the steady clock is the real one, on fake timers, so this is also the check that the words still count by themselves.
 */
jest.mock('expo-router', () => ({ useIsFocused: () => true }));
const mockExposure = {
  status: 'ready',
  exposure: { exposureId: 'e', document: {}, recorder: {} },
};
jest.mock('../threads/reel-encounter', () => ({
  useReelExposure: () => ({ state: mockExposure, start: () => undefined }),
}));
let mockPlayerRenders = 0;
let mockChromeRenders = 0;
let mockStartedAt: number | undefined;
/** What the player reports, as its own time updates would. */
let mockReport: (positionMs: number) => void = () => undefined;
const mockSeekBy = jest.fn();
jest.mock('../reel/activated-reel-view', () => ({
  ActivatedReelView: function Player(props: {
    initialPositionMs: number;
    controls: { controlsRef: { current: unknown } };
    children: (playback: unknown) => ReactNode;
  }) {
    const { Profiler, useState: held } = jest.requireActual<typeof React>('react');
    const [positionMs, setPositionMs] = held(props.initialPositionMs);
    mockReport = setPositionMs;
    mockPlayerRenders++;
    mockStartedAt ??= props.initialPositionMs;
    props.controls.controlsRef.current = { toggle: () => undefined, seekBy: mockSeekBy };
    return (
      <Profiler id="chrome" onRender={() => mockChromeRenders++}>
        {props.children({ positionMs, playing: true, muted: false, durationMs: 70_000 })}
      </Profiler>
    );
  },
}));

const sessionId = 'session';
const base = {
  sessionId,
  reel: { assetId: 'a', assetRevision: 1, title: 'How big is the universe?', durationMs: 70_000 },
  youIn: true,
  canStop: false,
};
const scope = { active: true } as unknown as AccountScope;
const controller = {
  getState: () => ({ joinedHere: [] }),
  leave: () => Promise.resolve(true),
} as unknown as RoomWatchController;

/** A read that arrived just now, on the device's steady clock. */
function Stage({ session, joined }: { readonly session: WatchSessionView; readonly joined: boolean }) {
  const [state] = useState(
    () =>
      ({
        receivedAt: performance.now(),
        joinedHere: joined ? [sessionId] : [],
      }) as unknown as RoomWatchState,
  );
  return (
    <DisplayProvider value={{ width: 390, textScale: 1, reducedMotion: true }}>
      <WatchStage scope={scope} session={session} state={state} controller={controller} />
    </DisplayProvider>
  );
}
/** Time passes a tick at a time, each drawn before the next: one long step would draw many ticks as one. */
async function advance(ms: number) {
  for (let passed = 0; passed < ms; passed += 100) await act(() => jest.advanceTimersByTimeAsync(100));
}
const line = () => screen.getByTestId('watch-line');

beforeEach(() => {
  jest.useFakeTimers();
  mockPlayerRenders = 0;
  mockChromeRenders = 0;
  mockStartedAt = undefined;
  mockSeekBy.mockClear();
});
afterEach(() => jest.useRealTimers());

it('ten seconds of watching together draw the player not once, and the words and the bar as they change', async () => {
  await render(<Stage joined session={{ phase: 'playing', elapsedMs: 41_000, ...base }} />);
  const player = mockPlayerRenders;
  const chrome = mockChromeRenders;
  await advance(10_000);
  expect(mockPlayerRenders).toBe(player);
  expect(line()).toHaveTextContent('0:51 / 1:10 · synced for everyone');
  expect(screen.getByRole('progressbar').props.accessibilityLabel).toBe('0:51 / 1:10 · synced for everyone');
  // Ten new seconds and fourteen new percents of the bar; 50 looks at the clock would draw 50 times.
  expect(mockChromeRenders - chrome).toBeLessThanOrEqual(24);
  expect(mockSeekBy).not.toHaveBeenCalled();
});

it('moves a player that drifted to where the clock is when the player next reports, and not again while that lands', async () => {
  await render(<Stage joined session={{ phase: 'playing', elapsedMs: 41_000, ...base }} />);
  await advance(4_000);
  expect(mockSeekBy).not.toHaveBeenCalled();
  await act(() => mockReport(38_000));
  expect(mockSeekBy.mock.calls).toEqual([[7]]);
  await advance(2_900);
  await act(() => mockReport(38_400));
  expect(mockSeekBy).toHaveBeenCalledTimes(1);
  await advance(200);
  await act(() => mockReport(38_600));
  expect(mockSeekBy).toHaveBeenCalledTimes(2);
});

it('counts down to the first frame, starts the player where the clock is, and says when the Reel is over', async () => {
  await render(<Stage joined session={{ phase: 'starting', startsInMs: 4_000, ...base }} />);
  expect(screen.getByTestId('watch-title')).toHaveTextContent('Starting in 4 s');
  await advance(2_000);
  expect(screen.getByTestId('watch-title')).toHaveTextContent('Starting in 2 s');
  expect(mockStartedAt).toBeUndefined();
  await advance(2_000);
  expect(mockStartedAt).toBe(0);
  expect(line()).toHaveTextContent('0:00 / 1:10 · synced for everyone');
  await advance(70_000);
  expect(screen.getByTestId('watch-title')).toHaveTextContent('That’s the Reel.');
});

it('counts for somebody who has not joined too', async () => {
  await render(<Stage joined={false} session={{ phase: 'playing', elapsedMs: 41_000, ...base, youIn: false }} />);
  await advance(10_000);
  expect(line()).toHaveTextContent('0:51 / 1:10 · synced for everyone');
});
