import { createRef } from 'react';
import { act, fireEvent, render, screen, waitFor } from '@testing-library/react-native';
import { createAccountScope, memoryStore, type AccountScope } from '@knowscroll/client-core';
import { DisplayProvider, type ReelControls } from '@knowscroll/ui';
import { defaultDevicePreferences } from '../account/device-preferences';
import { DevicePreferencesProvider } from '../../providers/device-preferences';
import { ReelEncounter } from './reel-encounter';

// The real component, AccountScope and response parsing over labelled HTTP fixtures. Only the
// player view, the recorder and route focus are stand-ins: no playback or backend is claimed.
let mockFocused = true;
jest.mock('expo-router', () => ({ useIsFocused: () => mockFocused }));
const mockViewProps = jest.fn<
  void,
  [
    {
      active: boolean;
      initialMuted?: boolean;
      initialPlaying?: boolean;
      small?: boolean;
      controls?: { tapToToggle?: boolean; controlsRef: unknown };
    },
  ]
>();
const mockToggle = jest.fn();
const mockSeekBy = jest.fn();
const mockToggleMuted = jest.fn();
jest.mock('../reel/activated-reel-view', () => ({
  ActivatedReelView: (props: {
    active: boolean;
    controls?: { controlsRef: { current: unknown } };
    children?: (playback: unknown) => unknown;
  }) => {
    mockViewProps(props);
    if (props.controls) props.controls.controlsRef.current = { toggle: mockToggle, seekBy: mockSeekBy };
    return props.children?.({
      positionMs: 0,
      durationMs: 20000,
      playing: false,
      status: 'ready',
      muted: false,
      toggleMuted: mockToggleMuted,
    });
  },
}));
const mockRecorder = {
  sessionId: 'CI recorder',
  sample: jest.fn(),
  discontinuity: jest.fn(),
  flush: jest.fn(),
  suspend: jest.fn(),
  resume: jest.fn(),
  end: jest.fn(),
};
jest.mock('@knowscroll/client-core', () => ({
  ...jest.requireActual<object>('@knowscroll/client-core'),
  createReelRecorder: () => mockRecorder,
}));
jest.mock('../../platform/command-id', () => ({
  newCommandId: () => jest.requireActual<{ randomUUID: () => string }>('node:crypto').randomUUID(),
}));

const id = (n: number) => `0199a000-0000-7000-8000-${String(n).padStart(12, '0')}`;
const json = (body: unknown) =>
  new Response(JSON.stringify(body), { status: 200, headers: { 'content-type': 'application/json' } });

/** How often a Reel was opened on the server: each one is an exposure. */
let opens = 0;

function fixtureScope(there = true): AccountScope {
  return createAccountScope({
    account: { accountId: id(3), universeId: id(4), privacyEpoch: 1, email: 'fixture@threads.test' },
    baseUrl: 'https://fixture.threads.test',
    authorization: () => undefined,
    store: memoryStore(),
    fetch: async (request) => {
      const path = new URL(request.url).pathname;
      const body = (await request.clone().json()) as Record<string, unknown>;
      if (path === '/v1/privacy/recording/read') {
        const claim = request.headers.get('x-ks-scope')!.split(':');
        return json({
          version: 'recording-policy.v1',
          ...body,
          scope: { accountId: claim[0], privacyEpoch: Number(claim[1]) },
          revision: 1,
          policy: { on: true, generation: 1 },
        });
      }
      if (path === '/v1/experience/open') {
        opens += 1;
        if (!there) return new Response('{}', { status: 404, headers: { 'content-type': 'application/json' } });
        return json({
          commandId: body['commandId'],
          exposureId: id(5),
          assetId: id(6),
          assetRevision: 1,
          kind: 'reel',
          revision: 1,
          replayed: false,
        });
      }
      if (path === '/v1/media/grants')
        return json({
          document: {
            schemaVersion: 'reel-document.v1',
            assetId: id(6),
            revision: 1,
            title: 'Fixture Reel',
            summary: 'CI only',
            language: 'en',
            truthLabel: 'generated',
            fixture: true,
            captions: 'burned_in',
            mediaKey: `sha256/aa/${'a'.repeat(64)}.mp4`,
            durationMs: 20000,
            width: 1080,
            height: 1920,
          },
          path: '/media/fixture',
          expiresAt: '2099-10-20T18:00:00.000Z',
        });
      if (path === '/v1/experience/activate')
        return json({
          commandId: body['commandId'],
          exposureId: id(5),
          activatedAt: '2026-10-24T08:00:00.000Z',
          revision: 1,
          replayed: false,
        });
      throw new Error(`Unexpected fixture request: ${path}`);
    },
  });
}

const encounter = (scope: AccountScope, active = true) => (
  <DisplayProvider value={{ width: 390, textScale: 1, reducedMotion: true }}>
    <ReelEncounter scope={scope} assetId={id(6)} title="The edge" active={active} />
  </DisplayProvider>
);
const withSoundOff = (scope: AccountScope) => (
  <DisplayProvider value={{ width: 390, textScale: 1, reducedMotion: true }}>
    <DevicePreferencesProvider initial={{ ...defaultDevicePreferences, reelSound: false }}>
      <ReelEncounter scope={scope} assetId={id(6)} title="The edge" active />
    </DevicePreferencesProvider>
  </DisplayProvider>
);
const lastActive = () => mockViewProps.mock.calls.at(-1)?.[0].active;

beforeEach(() => {
  mockFocused = true;
  opens = 0;
  mockViewProps.mockClear();
  mockToggle.mockClear();
  mockRecorder.discontinuity.mockClear();
});

describe('a Reel played inside a thread or a snippet viewer', () => {
  it('shows only a poster until the person presses Watch, and opens nothing before that', async () => {
    const scope = fixtureScope();
    const fetched = jest.spyOn(globalThis, 'fetch');
    await render(encounter(scope));
    expect(screen.getByRole('button', { name: 'Watch' })).toBeOnTheScreen();
    expect(mockViewProps).not.toHaveBeenCalled();
    expect(fetched).not.toHaveBeenCalled();
  });

  it('opens at once where Watch was pressed before it was on the screen, plays, and opens only once', async () => {
    const scope = fixtureScope();
    const now = (
      <DisplayProvider value={{ width: 390, textScale: 1, reducedMotion: true }}>
        <ReelEncounter scope={scope} assetId={id(6)} title="The edge" active startNow />
      </DisplayProvider>
    );
    const view = await render(now);
    await waitFor(() => expect(lastActive()).toBe(true));
    expect(mockViewProps.mock.calls.at(-1)?.[0].initialPlaying).toBe(true);
    expect(screen.queryByRole('button', { name: 'Watch' })).toBeNull();
    await act(() => view.rerender(now));
    expect(opens).toBe(1);
  });

  it('leaves the controls to a screen that draws its own, also while it is a small picture', async () => {
    const own = { controlsRef: createRef<ReelControls>(), draw: jest.fn(() => null) };
    const small = (is: boolean, scope: AccountScope) => (
      <DisplayProvider value={{ width: 390, textScale: 1, reducedMotion: true }}>
        <ReelEncounter scope={scope} assetId={id(6)} title="The edge" active startNow own={own} small={is} />
      </DisplayProvider>
    );
    const scope = fixtureScope();
    const view = await render(small(false, scope));
    await waitFor(() => expect(own.draw).toHaveBeenCalledWith(expect.objectContaining({ durationMs: 20000 })));
    expect(screen.queryByRole('button')).toBeNull();
    expect(mockViewProps.mock.calls.at(-1)?.[0]).toMatchObject({ small: false, controls: { tapToToggle: false } });
    own.controlsRef.current?.toggle();
    expect(mockToggle).toHaveBeenCalledTimes(1);
    await act(() => view.rerender(small(true, scope)));
    expect(mockViewProps.mock.calls.at(-1)?.[0].small).toBe(true);
    expect(opens).toBe(1);
  });

  it('says that the Reel could not be opened', async () => {
    const failed = jest.fn();
    await render(
      <DisplayProvider value={{ width: 390, textScale: 1, reducedMotion: true }}>
        <ReelEncounter scope={fixtureScope(false)} assetId={id(6)} title="The edge" active startNow onFailed={failed} />
      </DisplayProvider>,
    );
    await waitFor(() => expect(failed).toHaveBeenCalledTimes(1));
  });

  it('opens with sound by default, and muted when "Start Reels with sound" is off', async () => {
    const scope = fixtureScope();
    const first = await render(encounter(scope));
    await fireEvent.press(screen.getByRole('button', { name: 'Watch' }));
    await waitFor(() => expect(lastActive()).toBe(true));
    expect(mockViewProps.mock.calls.at(-1)?.[0].initialMuted).toBe(false);
    await first.unmount();

    mockViewProps.mockClear();
    await render(withSoundOff(fixtureScope()));
    await fireEvent.press(screen.getByRole('button', { name: 'Watch' }));
    await waitFor(() => expect(lastActive()).toBe(true));
    expect(mockViewProps.mock.calls.at(-1)?.[0].initialMuted).toBe(true);
  });

  it('pauses the player when another screen takes focus, and does not start it again by itself', async () => {
    const scope = fixtureScope();
    const view = await render(encounter(scope));
    await fireEvent.press(screen.getByRole('button', { name: 'Watch' }));
    await waitFor(() => expect(lastActive()).toBe(true));

    mockFocused = false;
    await act(() => view.rerender(encounter(scope)));
    expect(lastActive()).toBe(false);
    expect(mockRecorder.discontinuity).toHaveBeenCalled();

    // Coming back to the screen makes the player eligible again; playing is still the person's choice.
    mockFocused = true;
    await act(() => view.rerender(encounter(scope)));
    expect(lastActive()).toBe(true);
  });

  it('stays paused while the thread says so, whether or not the screen has focus', async () => {
    const scope = fixtureScope();
    const view = await render(encounter(scope));
    await fireEvent.press(screen.getByRole('button', { name: 'Watch' }));
    await waitFor(() => expect(lastActive()).toBe(true));
    await act(() => view.rerender(encounter(scope, false)));
    expect(lastActive()).toBe(false);
    expect(mockRecorder.discontinuity).toHaveBeenCalled();
  });

  it('draws its own compact controls, the only ones on the screen, wired to the player', async () => {
    const scope = fixtureScope();
    await render(encounter(scope));
    await fireEvent.press(screen.getByRole('button', { name: 'Watch' }));
    await waitFor(() => expect(lastActive()).toBe(true));
    expect(mockViewProps.mock.calls.at(-1)?.[0].controls?.tapToToggle).toBe(false);

    await fireEvent.press(screen.getByRole('button', { name: 'Back 10s' }));
    await fireEvent.press(screen.getByRole('button', { name: 'Play' }));
    await fireEvent.press(screen.getByRole('togglebutton', { name: 'Mute' }));

    expect(mockSeekBy).toHaveBeenCalledWith(-10);
    expect(mockToggle).toHaveBeenCalledTimes(1);
    expect(mockToggleMuted).toHaveBeenCalledTimes(1);
  });
});
