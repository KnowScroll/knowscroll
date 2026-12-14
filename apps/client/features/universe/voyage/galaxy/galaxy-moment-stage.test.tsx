import { act, fireEvent, render } from '@testing-library/react-native';
import { StyleSheet } from 'react-native';
import type { AccountScope } from '@knowscroll/client-core';
import { SAMPLE_SPACE } from '../../space/space-definition';
import { createOverStop } from '../over-stop';
import { StageRoomContext } from '../stage-room';
import type { GalaxyMomentRun } from '../voyage-control';
import { galaxyWorldsOf } from './galaxy-data';
import { device, endDeviceScopes, id } from './galaxy-moment-device.fixture';
import { MOMENT_TAIL } from './galaxy-moment';
import { GalaxyMomentLayer, GalaxyMomentStopContext, REST_BEFORE_MOMENT_MS } from './galaxy-moment-stage';

// The native UUID is replaced only in these authored fixtures.
jest.mock('../../../../platform/command-id', () => {
  let n = 70000;
  return { newCommandId: () => `0199a000-0000-7000-8000-${(n++).toString(16).padStart(12, '0')}` };
});

// Time is the test's: the rest before the moment (400 ms), the server's round trip and the screen's own frames all run on it.
beforeEach(() => {
  jest.useFakeTimers();
});
afterEach(() => {
  endDeviceScopes();
  jest.useRealTimers();
});

/** Lets `ms` of the test's time pass, with the promises it wakes. */
const pass = (ms: number) => act(() => jest.advanceTimersByTimeAsync(ms));
/** Long enough for the camera to have rested, the read and the claim to have come back, and the moment to have mounted. */
const rested = () => pass(REST_BEFORE_MOMENT_MS + 300);

const system = { ...SAMPLE_SPACE.systems[0]!, id: id(11), name: 'Machine learning' };
const worlds = galaxyWorldsOf([id(11)], [system], new Map()).worlds;

interface Props {
  own?: boolean;
  at?: string | null;
  resting?: boolean;
  blocked?: boolean;
  reducedMotion?: boolean;
  worlds?: typeof worlds;
}

/** The layer as the stage mounts it, and the moment's clocks it hands the driver (null as each ends). */
async function mountLayer(scope: AccountScope, props: Props = {}, stop = createOverStop()) {
  const runs: (GalaxyMomentRun | null)[] = [];
  const focusBack = jest.fn();
  const onRun = (run: GalaxyMomentRun | null) => runs.push(run);
  const element = (next: Props) => (
    <GalaxyMomentStopContext value={stop}>
      <GalaxyMomentLayer
        scope={scope}
        own={next.own ?? true}
        at={next.at === undefined ? id(11) : next.at}
        resting={next.resting ?? true}
        blocked={next.blocked ?? false}
        worlds={next.worlds ?? worlds}
        height={844}
        reducedMotion={next.reducedMotion ?? false}
        onRun={onRun}
        onFocusBack={focusBack}
      />
    </GalaxyMomentStopContext>
  );
  const view = await render(element(props));
  return {
    view,
    runs,
    stop,
    focusBack,
    rerender: (next: Props) => view.rerender(element(next)),
    /** The moment's clock the driver was handed, once the camera has rested and it has been claimed. */
    run: async (): Promise<GalaxyMomentRun> => {
      await rested();
      expect(runs.at(-1)).toBeTruthy();
      return runs.at(-1)!;
    },
  };
}

/** The driver drawing the moment's frames at these moment seconds (a frame's `at` may set state, so inside `act`). */
const draw = (run: GalaxyMomentRun, ...seconds: number[]) =>
  act(() => {
    for (const each of seconds) run.at(each);
  });

describe('the moment a star becomes a galaxy, hooked into the stage', () => {
  it('plays once: claims where the camera rests at the galaxy, shows its sentences, and finishes shown at its end', async () => {
    const server = device({});
    const layer = await mountLayer(server.scope);
    // Nothing is asked until the camera has stayed.
    await pass(REST_BEFORE_MOMENT_MS - 100);
    expect(server.calls).toEqual([]);
    const run = await layer.run();
    expect(run.systemId).toBe(id(11));
    expect(server.paths()).toEqual(['read', 'claim']);
    await draw(run, 0, 1);
    await pass(100);
    expect(layer.view.getByText('Machine learning has outgrown one star.')).toBeTruthy();
    expect(layer.view.getByTestId('galaxy-moment-skip')).toBeTruthy();
    // The galaxy is there: it is told shown at once, with its last sentence still up and the chip gone.
    await draw(run, 30, 8);
    await pass(100);
    expect(server.paths()).toEqual(['read', 'claim', 'finish']);
    expect(server.calls[2]!.body).toMatchObject({ systemId: id(11), disposition: 'shown' });
    expect(layer.view.getByText('Machine learning is a galaxy now.')).toBeTruthy();
    expect(layer.view.queryByTestId('galaxy-moment-skip')).toBeNull();
    expect(layer.runs.at(-1)).toBe(run);
    // Once the last sentence has gone the screen is clear.
    await draw(run, 8 + MOMENT_TAIL + 1);
    await pass(100);
    expect(layer.runs.at(-1)).toBeNull();
    expect(layer.view.queryByTestId('galaxy-moment-caption')).toBeNull();
    // It does not play again, nor ask again, when the person comes back to the galaxy.
    await layer.rerender({ at: null });
    await layer.rerender({ at: id(11) });
    await rested();
    expect(server.paths()).toEqual(['read', 'claim', 'finish']);
    expect(layer.runs.at(-1)).toBeNull();
  });

  it('is live until it reaches the galaxy, and not live from then on, while its last sentence is still up', async () => {
    const server = device({});
    const layer = await mountLayer(server.scope);
    const run = await layer.run();
    expect(run.live()).toBe(true);
    await draw(run, 0, 1);
    expect(run.live()).toBe(true);
    await draw(run, 30, 8);
    expect(run.live()).toBe(false);
    expect(layer.runs.at(-1)).toBe(run);
  });

  it('keeps an empty status region up before its first sentence, so the sentences are announced', async () => {
    const server = device({});
    const layer = await mountLayer(server.scope);
    const run = await layer.run();
    await pass(100);
    const region = layer.view.getByTestId('galaxy-moment-caption');
    expect(region).toBeTruthy();
    expect(layer.view.queryByText(/outgrown/)).toBeNull();
    await draw(run, 0, 1);
    await pass(100);
    expect(layer.view.getByText('Machine learning has outgrown one star.')).toBeTruthy();
  });

  it('skips to the end on the Skip chip, finishing it skipped at once, with the second sentence still to show', async () => {
    const server = device({});
    const layer = await mountLayer(server.scope);
    const run = await layer.run();
    await draw(run, 0, 1);
    await pass(100);
    await fireEvent.press(layer.view.getByTestId('galaxy-moment-skip'));
    await draw(run, 1.1);
    await pass(100);
    expect(server.calls[2]!.body).toMatchObject({ disposition: 'skipped' });
    expect(layer.view.getByText('Machine learning is a galaxy now.')).toBeTruthy();
    // The person leaves during the last sentence: it was told once, and nothing more is sent.
    await layer.rerender({ at: null });
    await pass(100);
    expect(server.paths()).toEqual(['read', 'claim', 'finish']);
    expect(layer.runs.at(-1)).toBeNull();
  });

  it('ends on a Skip press even when no frame comes to answer it', async () => {
    const server = device({});
    const layer = await mountLayer(server.scope);
    const run = await layer.run();
    await draw(run, 0, 1);
    await pass(100);
    await fireEvent.press(layer.view.getByTestId('galaxy-moment-skip'));
    // The driver draws no frame (the loop is paused, or reduced motion has turned on): the press still ends it.
    await pass(1000);
    expect(server.calls[2]!.body).toMatchObject({ disposition: 'skipped' });
    expect(layer.runs.at(-1)).toBeNull();
    expect(layer.view.queryByTestId('galaxy-moment-skip')).toBeNull();
  });

  it('skips on a tap anywhere on the screen', async () => {
    const server = device({});
    const layer = await mountLayer(server.scope);
    const run = await layer.run();
    await draw(run, 0, 1);
    await pass(100);
    await fireEvent.press(layer.view.getByTestId('galaxy-moment-skip-area', { includeHiddenElements: true }));
    await draw(run, 1.1);
    await pass(100);
    expect(layer.view.getByText('Machine learning is a galaxy now.')).toBeTruthy();
    expect(run.at(1.2)?.done).toBe(true);
    expect(server.calls[2]!.body).toMatchObject({ disposition: 'skipped' });
  });

  it('skips on Back or Escape, which the screen hands to the stage, and only while it plays', async () => {
    const server = device({});
    const stop = createOverStop();
    const layer = await mountLayer(server.scope, {}, stop);
    expect(stop.close()).toBe(false);
    const run = await layer.run();
    await draw(run, 0, 1);
    await act(() => {
      expect(stop.close()).toBe(true);
    });
    await draw(run, 1.1);
    expect(run.at(1.2)?.done).toBe(true);
    // Once it has reached the galaxy there is nothing left to skip: Back is the galaxy's own.
    expect(stop.close()).toBe(false);
    await draw(run, 1.1 + MOMENT_TAIL + 1);
    await pass(100);
    expect(layer.runs.at(-1)).toBeNull();
    expect(stop.close()).toBe(false);
  });

  it('finishes it skipped when the person leaves while it plays', async () => {
    const server = device({});
    const layer = await mountLayer(server.scope);
    const run = await layer.run();
    await draw(run, 0, 1);
    await layer.rerender({ at: null });
    await pass(100);
    expect(server.calls[2]?.body).toMatchObject({ disposition: 'skipped' });
    expect(layer.runs.at(-1)).toBeNull();
    expect(layer.view.queryByTestId('galaxy-moment-skip')).toBeNull();
  });

  it('waits for the camera to rest: a flight that starts before the time is up starts it again', async () => {
    const server = device({});
    const layer = await mountLayer(server.scope, { at: id(11) });
    // The target changed a frame before the flight began: for that frame the camera looks to be at rest.
    await pass(REST_BEFORE_MOMENT_MS / 4);
    await layer.rerender({ at: id(11), resting: false });
    await pass(REST_BEFORE_MOMENT_MS * 3);
    expect(server.calls).toEqual([]);
    expect(layer.runs).toEqual([]);
    // It lands, and once it has stayed it asks, and plays.
    await layer.rerender({ at: id(11), resting: true });
    await layer.run();
    expect(server.paths()).toEqual(['read', 'claim']);
  });

  it('keeps playing through a short flight inside the stop, and ends only when the camera leaves the galaxy', async () => {
    const server = device({});
    const layer = await mountLayer(server.scope);
    const run = await layer.run();
    await draw(run, 0, 1);
    await layer.rerender({ resting: false });
    await layer.rerender({ resting: true });
    await pass(100);
    expect(server.paths()).toEqual(['read', 'claim']);
    expect(layer.runs.at(-1)).toBe(run);
    await layer.rerender({ at: null });
    await pass(100);
    expect(server.calls[2]?.body).toMatchObject({ disposition: 'skipped' });
  });

  it('does not rest, claim or start while the screen is covered, and starts when it is uncovered', async () => {
    const server = device({});
    const layer = await mountLayer(server.scope, { blocked: true });
    await pass(REST_BEFORE_MOMENT_MS * 4);
    expect(server.calls).toEqual([]);
    expect(layer.runs).toEqual([]);
    await layer.rerender({ blocked: false });
    await layer.run();
    expect(server.paths()).toEqual(['read', 'claim']);
  });

  it('ends at the galaxy, finished skipped, when the screen is covered while it plays (not in front, a card or a map up)', async () => {
    const server = device({});
    const layer = await mountLayer(server.scope);
    const run = await layer.run();
    await draw(run, 0, 1);
    await pass(100);
    await layer.rerender({ blocked: true });
    await pass(100);
    expect(server.calls[2]?.body).toMatchObject({ disposition: 'skipped' });
    expect(layer.runs.at(-1)).toBeNull();
    expect(layer.view.queryByTestId('galaxy-moment-skip')).toBeNull();
    // Uncovered again, it does not play: it was claimed, and seen so far as the person was there.
    await layer.rerender({ blocked: false });
    await rested();
    expect(layer.runs.at(-1)).toBeNull();
  });

  it('ends at the galaxy when reduced motion turns on while it plays', async () => {
    const server = device({});
    const layer = await mountLayer(server.scope);
    const run = await layer.run();
    await draw(run, 0, 1);
    await layer.rerender({ reducedMotion: true });
    await pass(100);
    expect(server.calls[2]?.body).toMatchObject({ disposition: 'skipped' });
    expect(layer.runs.at(-1)).toBeNull();
    expect(layer.view.queryByTestId('galaxy-moment-skip')).toBeNull();
  });

  it('ends it at the galaxy when the driver stops asking for it for good, so no stale Skip chip hangs', async () => {
    const server = device({});
    const layer = await mountLayer(server.scope);
    const run = await layer.run();
    await draw(run, 0, 1);
    await pass(100);
    expect(layer.view.getByTestId('galaxy-moment-skip')).toBeTruthy();
    // No frame asks for its state for seconds, while the screen goes on drawing.
    await pass(5000);
    expect(server.calls[2]?.body).toMatchObject({ disposition: 'skipped' });
    expect(layer.runs.at(-1)).toBeNull();
    expect(layer.view.queryByTestId('galaxy-moment-skip')).toBeNull();
  });

  it('does not take a moment the driver keeps asking for as lost', async () => {
    const server = device({});
    const layer = await mountLayer(server.scope);
    const run = await layer.run();
    for (let second = 0; second < 6; second += 1) {
      await draw(run, second * 0.5);
      await pass(500);
    }
    expect(server.paths()).toEqual(['read', 'claim']);
    expect(layer.runs.at(-1)).toBe(run);
  });

  it('plays the moment it began with when the data it was planned from is made again, and when the list of galaxies blinks', async () => {
    const server = device({});
    const layer = await mountLayer(server.scope);
    const run = await layer.run();
    await draw(run, 0, 1);
    // A refresh makes the galaxy's data again (a new object, as the screen's read does): the plan is not made again.
    await layer.rerender({ worlds: galaxyWorldsOf([id(11)], [system], new Map()).worlds });
    await pass(100);
    expect(layer.runs.at(-1)).toBe(run);
    // The list of galaxies is empty for a render: the moment is not taken off the screen.
    await layer.rerender({ worlds: [] });
    await pass(100);
    expect(layer.runs.at(-1)).toBe(run);
    expect(layer.view.getByTestId('galaxy-moment-skip')).toBeTruthy();
    expect(server.paths()).toEqual(['read', 'claim']);
  });

  it('stands the sentence and the chip clear above the bottom chrome the screen measured', async () => {
    const server = device({});
    const runs: (GalaxyMomentRun | null)[] = [];
    const view = await render(
      <StageRoomContext value={{ top: 100, bottom: 600, globeRoom: null }}>
        <GalaxyMomentLayer
          scope={server.scope}
          own
          at={id(11)}
          resting
          blocked={false}
          worlds={worlds}
          height={844}
          reducedMotion={false}
          onRun={(run) => runs.push(run)}
          onFocusBack={() => undefined}
        />
      </StageRoomContext>,
    );
    await rested();
    await draw(runs.at(-1)!, 0, 1);
    await pass(100);
    // 844 - 600 points of the stage are the bottom stack's.
    const bottomOf = (style: unknown): unknown =>
      (StyleSheet.flatten(style as never) as { bottom?: number } | undefined)?.bottom;
    expect(bottomOf(view.getByTestId('galaxy-moment-skip').parent?.props.style)).toBe(244 + 12);
    expect(bottomOf(view.getByTestId('galaxy-moment-caption').props.style)).toBe(244 + 84);
  });

  it('plays nothing and asks nothing in a friend’s Universe or while the camera is not at the galaxy', async () => {
    const server = device({});
    const friend = await mountLayer(server.scope, { own: false });
    const away = await mountLayer(server.scope, { at: null });
    await pass(REST_BEFORE_MOMENT_MS * 4);
    expect(server.calls).toEqual([]);
    expect(friend.runs).toEqual([]);
    expect(away.runs).toEqual([]);
  });

  it('plays nothing under reduced motion: the finished galaxy shows and it is told shown at once', async () => {
    const server = device({});
    const layer = await mountLayer(server.scope, { reducedMotion: true });
    await rested();
    expect(server.paths()).toEqual(['read', 'claim', 'finish']);
    expect(server.calls[2]!.body).toMatchObject({ disposition: 'shown' });
    expect(layer.runs).toEqual([]);
    expect(layer.view.queryByTestId('galaxy-moment-caption')).toBeNull();
    expect(layer.view.queryByTestId('galaxy-moment-skip')).toBeNull();
  });

  it('plays nothing when another device holds it', async () => {
    const server = device({ claim: 'already_claimed' });
    const layer = await mountLayer(server.scope);
    await rested();
    expect(server.paths()).toEqual(['read', 'claim']);
    expect(layer.runs).toEqual([]);
  });

  it('uses nothing up when the person leaves before the claim comes back: nothing is finished, and it plays at the next rest', async () => {
    const server = device({ gate: 'claim' });
    const layer = await mountLayer(server.scope);
    await rested();
    expect(server.paths()).toEqual(['read', 'claim']);
    await layer.rerender({ at: null });
    server.open.claim();
    await pass(100);
    expect(server.paths()).toEqual(['read', 'claim']);
    expect(layer.runs).toEqual([]);
    await layer.rerender({ at: id(11) });
    await rested();
    expect(server.paths()).toEqual(['read', 'claim', 'claim']);
    expect(layer.runs.at(-1)).toBeTruthy();
  });
});
