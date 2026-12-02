import type { ReactNode } from 'react';
import { act, renderHook } from '@testing-library/react-native';
import type { FormationPresentationState } from '@knowscroll/client-core';
import type { UniverseIndex } from '../../universe-layout';
import { planetsShown, starsShown, useHeldPlaces } from './held-places';
import { NO_HELD } from './birth-hold';
import { createSkyBirth, SkyBirthContext } from './sky-birth';

/** A map of two stars, the first with two planets, as the header's counts read it. */
const index = {
  systems: [{ objectId: 's0' }, { objectId: 's9' }],
  planets: new Map([
    ['s0', [{ objectId: 'p0' }, { objectId: 'p1' }]],
    ['s9', [{ objectId: 'p9' }]],
  ]),
  planetCounts: new Map<string, number>(),
} as unknown as UniverseIndex;

describe('what the header counts of a map that holds places back for a birth', () => {
  it('counts every star and planet when none is held', () => {
    expect(starsShown(index, NO_HELD)).toBe(2);
    expect(planetsShown(index, 's0', NO_HELD)).toBe(2);
  });

  it('leaves a held star out of the stars, and a held planet out of its star’s planets, until they show', () => {
    expect(starsShown(index, new Set(['s9', 'p9']))).toBe(1);
    expect(planetsShown(index, 's9', new Set(['s9', 'p9']))).toBe(0);
    expect(planetsShown(index, 's0', new Set(['p1']))).toBe(1);
    // A held planet of another star changes nothing here.
    expect(planetsShown(index, 's0', new Set(['p9']))).toBe(2);
  });
});

const story = {} as unknown as FormationPresentationState;
const formation = {
  getState: () => story,
  subscribe: () => () => undefined,
};

describe('the held places, read by the screen', () => {
  it('is none where no story is told in the sky', async () => {
    const { result } = await renderHook(() => useHeldPlaces());
    expect(result.current).toBe(NO_HELD);
  });

  it('follows what the stage says it holds, and is the same set until that changes', async () => {
    const store = createSkyBirth(formation);
    const wrapper = ({ children }: { children: ReactNode }) => (
      <SkyBirthContext value={store}>{children}</SkyBirthContext>
    );
    const { result } = await renderHook(() => useHeldPlaces(), { wrapper });
    expect(result.current.size).toBe(0);
    const held = new Set(['s9', 'p9']);
    await act(() => store.setHeld(held));
    expect(result.current).toBe(held);
    // Something else changing in the store leaves the same set.
    await act(() => store.reconsider());
    expect(result.current).toBe(held);
    await act(() => store.setHeld(NO_HELD));
    expect(result.current.size).toBe(0);
  });
});

describe('the sky birth store', () => {
  it('keeps what the stage holds in its state, and tells readers once per change', () => {
    const store = createSkyBirth(formation);
    const heard = jest.fn();
    store.subscribe(heard);
    const held = new Set(['s9']);
    store.setHeld(held);
    expect(store.getState().held).toBe(held);
    store.setHeld(held);
    expect(heard).toHaveBeenCalledTimes(1);
    expect((store.getState() as { play: unknown }).play).toBeNull();
  });
});
