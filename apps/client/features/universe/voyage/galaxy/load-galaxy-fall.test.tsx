import { act, render, renderHook } from '@testing-library/react-native';
import type * as React from 'react';
import type { ComponentProps } from 'react';
import type * as ReactNative from 'react-native';
import { createFallDoor } from './galaxy-fall-door';
import { GalaxyFallStageOnDemand, useGalaxyFallStage, type FallNeed } from './load-galaxy-fall';

/** Each time the stage's code is asked for, and whether it arrives. The stage is a stand-in: its own tests are its own. */
const mockCode = { asked: 0, arrives: true };
jest.mock('./fetch-galaxy-fall', () => {
  const { createElement } = jest.requireActual<typeof React>('react');
  const { View } = jest.requireActual<typeof ReactNative>('react-native');
  const Stage = ({ at }: { readonly at: string | null }) => createElement(View, { testID: `stage-at-${String(at)}` });
  return {
    fetchGalaxyFallStage: () => {
      mockCode.asked += 1;
      return mockCode.arrives ? Promise.resolve(Stage) : Promise.reject(new Error('Loading module failed.'));
    },
  };
});

const door = createFallDoor();
const NEED: FallNeed = { door, own: true, galaxies: 1, visit: null };
const mount = (initialProps: FallNeed) => renderHook((need: FallNeed) => useGalaxyFallStage(need), { initialProps });
const settle = () => act(() => Promise.resolve());

describe('the fall’s stage, fetched on demand', () => {
  it('is not asked for in a friend’s Universe or the old look (no door, not own), nor without a galaxy', async () => {
    const hook = await mount({ ...NEED, door: null });
    await hook.rerender({ ...NEED, own: false, visit: 'g1' });
    await hook.rerender({ ...NEED, galaxies: 0, visit: 'g1' });
    await settle();
    expect(mockCode.asked).toBe(0);
    expect(hook.result.current).toBeNull();
    await hook.unmount();
  });

  it('is asked for again at a new visit where it did not arrive, and once here is kept', async () => {
    // It does not arrive (offline, or a newer deploy): nothing is thrown, and there is no stage.
    mockCode.arrives = false;
    const hook = await mount(NEED);
    await settle();
    expect(mockCode.asked).toBe(1);
    expect(hook.result.current).toBeNull();

    // Nothing hammers the server: only a new visit to a black hole asks again.
    await hook.rerender({ ...NEED });
    await settle();
    expect(mockCode.asked).toBe(1);

    mockCode.arrives = true;
    await hook.rerender({ ...NEED, visit: 'g1' });
    await settle();
    expect(mockCode.asked).toBe(2);
    expect(hook.result.current).not.toBeNull();

    // Once here it stays, whatever is wanted, and nothing is asked for again.
    const stage = hook.result.current;
    await hook.rerender({ ...NEED, galaxies: 0 });
    await hook.rerender({ ...NEED, visit: 'g2' });
    await settle();
    expect(hook.result.current).toBe(stage);
    expect(mockCode.asked).toBe(2);
  });

  it('is mounted with the voyage stage’s own props, once its code is here and a galaxy is drawn', async () => {
    const world = { systemId: 'g1' } as ComponentProps<typeof GalaxyFallStageOnDemand>['worlds'][number];
    // Only what the loader reads is the test's to say; the rest is passed on as it is.
    const stage = (own: boolean, worlds: readonly (typeof world)[]) => (
      <GalaxyFallStageOnDemand
        {...({ door, at: 'g1', worlds } as unknown as ComponentProps<typeof GalaxyFallStageOnDemand>)}
        own={own}
      />
    );
    const view = await render(stage(true, []));
    await settle();
    expect(view.queryByTestId('stage-at-g1')).toBeNull();
    await view.rerender(stage(false, [world]));
    await settle();
    expect(view.queryByTestId('stage-at-g1')).toBeNull();
    await view.rerender(stage(true, [world]));
    await settle();
    expect(view.getByTestId('stage-at-g1')).toBeTruthy();
  });
});
