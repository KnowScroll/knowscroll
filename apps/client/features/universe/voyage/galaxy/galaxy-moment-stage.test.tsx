import { act, configure, fireEvent, render, waitFor } from '@testing-library/react-native';
import type { AccountScope } from '@knowscroll/client-core';
import { SAMPLE_SPACE } from '../../space/space-definition';
import { StyleSheet } from 'react-native';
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

// The moment is asked for once the camera has rested a moment, so what waits on the server waits that much longer.
configure({ asyncUtilTimeout: 4000 });

afterEach(endDeviceScopes);

const system = { ...SAMPLE_SPACE.systems[0]!, id: id(11), name: 'Machine learning' };
const worlds = galaxyWorldsOf([id(11)], [system], new Map()).worlds;

interface Props {
  own?: boolean;
  at?: string | null;
  resting?: boolean;
  reducedMotion?: boolean;
}

/** The layer as the stage mounts it, and the moment's clocks it hands the driver (null as each ends). */
async function mountLayer(scope: AccountScope, props: Props = {}, stop = createOverStop()) {
  const runs: (GalaxyMomentRun | null)[] = [];
  const element = (next: Props) => (
    <GalaxyMomentStopContext value={stop}>
      <GalaxyMomentLayer
        scope={scope}
        own={next.own ?? true}
        at={next.at === undefined ? id(11) : next.at}
        resting={next.resting ?? true}
        worlds={worlds}
        height={844}
        reducedMotion={next.reducedMotion ?? false}
        onRun={(run) => runs.push(run)}
      />
    </GalaxyMomentStopContext>
  );
  const view = await render(element(props));
  return {
    view,
    runs,
    stop,
    rerender: (next: Props) => view.rerender(element(next)),
    /** The moment's clock the driver was handed, once it was. */
    run: async (): Promise<GalaxyMomentRun> => {
      await waitFor(() => expect(runs.at(-1)).toBeTruthy());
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
    const run = await layer.run();
    expect(run.systemId).toBe(id(11));
    expect(server.paths()).toEqual(['read', 'claim']);
    await draw(run, 0, 1);
    await waitFor(() => expect(layer.view.getByText('Machine learning has outgrown one star.')).toBeTruthy());
    expect(layer.view.getByTestId('galaxy-moment-skip')).toBeTruthy();
    // The galaxy is there: it is told as shown once the last sentence has gone, and the screen is clear.
    await draw(run, 30, 8);
    await waitFor(() => expect(layer.view.getByText('Machine learning is a galaxy now.')).toBeTruthy());
    expect(layer.view.queryByTestId('galaxy-moment-skip')).toBeNull();
    await draw(run, 8 + MOMENT_TAIL + 1);
    await waitFor(() => expect(server.paths()).toEqual(['read', 'claim', 'finish']));
    expect(server.calls[2]!.body).toMatchObject({ systemId: id(11), disposition: 'shown' });
    await waitFor(() => expect(layer.runs.at(-1)).toBeNull());
    expect(layer.view.queryByTestId('galaxy-moment-caption')).toBeNull();
    // It does not play again, nor ask again, when the person comes back to the galaxy.
    await layer.rerender({ at: null });
    await layer.rerender({ at: id(11) });
    await act(() => new Promise((resolve) => setTimeout(resolve, 20)));
    expect(server.paths()).toEqual(['read', 'claim', 'finish']);
  });

  it('skips to the end on the Skip chip, finishing it skipped, with the second sentence still to show', async () => {
    const server = device({});
    const layer = await mountLayer(server.scope);
    const run = await layer.run();
    await draw(run, 0, 1);
    await waitFor(() => expect(layer.view.getByTestId('galaxy-moment-skip')).toBeTruthy());
    await fireEvent.press(layer.view.getByTestId('galaxy-moment-skip'));
    await draw(run, 1.1);
    await waitFor(() => expect(layer.view.getByText('Machine learning is a galaxy now.')).toBeTruthy());
    await draw(run, 1.1 + MOMENT_TAIL + 1);
    await waitFor(() => expect(server.paths()).toEqual(['read', 'claim', 'finish']));
    expect(server.calls[2]!.body).toMatchObject({ disposition: 'skipped' });
  });

  it('skips on a tap anywhere on the screen', async () => {
    const server = device({});
    const layer = await mountLayer(server.scope);
    const run = await layer.run();
    await draw(run, 0, 1);
    await waitFor(() =>
      expect(layer.view.getByTestId('galaxy-moment-skip-area', { includeHiddenElements: true })).toBeTruthy(),
    );
    await fireEvent.press(layer.view.getByTestId('galaxy-moment-skip-area', { includeHiddenElements: true }));
    await draw(run, 1.1);
    await waitFor(() => expect(layer.view.getByText('Machine learning is a galaxy now.')).toBeTruthy());
    expect(run.at(1.2)?.done).toBe(true);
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
    await waitFor(() => expect(layer.runs.at(-1)).toBeNull());
    expect(stop.close()).toBe(false);
  });

  it('finishes it skipped when the person leaves while it plays, and takes its clock from the driver', async () => {
    const server = device({});
    const layer = await mountLayer(server.scope);
    const run = await layer.run();
    await draw(run, 0, 1);
    await layer.rerender({ at: null });
    await waitFor(() => expect(server.calls[2]?.body).toMatchObject({ disposition: 'skipped' }));
    await waitFor(() => expect(layer.runs.at(-1)).toBeNull());
    expect(layer.view.queryByTestId('galaxy-moment-skip')).toBeNull();
    const again = await mountLayer(device({}).scope);
    await again.run();
    await again.view.unmount();
    await waitFor(() => expect(again.runs.at(-1)).toBeNull());
  });

  it('waits for the camera to rest: a flight that starts before the time is up starts it again', async () => {
    const server = device({});
    const layer = await mountLayer(server.scope, { at: id(11) });
    // The target changed a frame before the flight began: for that frame the camera looks to be at rest.
    await act(() => new Promise((resolve) => setTimeout(resolve, REST_BEFORE_MOMENT_MS / 4)));
    await layer.rerender({ at: id(11), resting: false });
    await act(() => new Promise((resolve) => setTimeout(resolve, REST_BEFORE_MOMENT_MS + 100)));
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
    await act(() => new Promise((resolve) => setTimeout(resolve, 30)));
    expect(server.paths()).toEqual(['read', 'claim']);
    expect(layer.runs.at(-1)).toBe(run);
    await layer.rerender({ at: null });
    await waitFor(() => expect(server.calls[2]?.body).toMatchObject({ disposition: 'skipped' }));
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
          worlds={worlds}
          height={844}
          reducedMotion={false}
          onRun={(run) => runs.push(run)}
        />
      </StageRoomContext>,
    );
    await waitFor(() => expect(runs.at(-1)).toBeTruthy());
    await draw(runs.at(-1)!, 0, 1);
    await waitFor(() => expect(view.getByTestId('galaxy-moment-skip')).toBeTruthy());
    // 844 - 600 points of the stage are the bottom stack's.
    const bottomOf = (style: unknown): unknown =>
      (StyleSheet.flatten(style as never) as { bottom?: number } | undefined)?.bottom;
    expect(bottomOf(view.getByTestId('galaxy-moment-skip').parent?.props.style)).toBe(244 + 12);
    expect(bottomOf(view.getByTestId('galaxy-moment-caption').props.style)).toBe(244 + 84);
  });

  it('plays nothing and asks nothing in a friend’s Universe or while the camera is not resting at the galaxy', async () => {
    const server = device({});
    const friend = await mountLayer(server.scope, { own: false });
    const away = await mountLayer(server.scope, { at: null });
    await act(() => new Promise((resolve) => setTimeout(resolve, 20)));
    expect(server.calls).toEqual([]);
    expect(friend.runs).toEqual([]);
    expect(away.runs).toEqual([]);
  });

  it('plays nothing under reduced motion: the finished galaxy shows and it is told shown at once', async () => {
    const server = device({});
    const layer = await mountLayer(server.scope, { reducedMotion: true });
    await waitFor(() => expect(server.paths()).toEqual(['read', 'claim', 'finish']));
    expect(server.calls[2]!.body).toMatchObject({ disposition: 'shown' });
    expect(layer.runs).toEqual([]);
    expect(layer.view.queryByTestId('galaxy-moment-caption')).toBeNull();
    expect(layer.view.queryByTestId('galaxy-moment-skip')).toBeNull();
  });

  it('plays nothing when another device holds it', async () => {
    const server = device({ claim: 'already_claimed' });
    const layer = await mountLayer(server.scope);
    await waitFor(() => expect(server.paths()).toEqual(['read', 'claim']));
    await act(() => new Promise((resolve) => setTimeout(resolve, 20)));
    expect(layer.runs).toEqual([]);
  });
});
