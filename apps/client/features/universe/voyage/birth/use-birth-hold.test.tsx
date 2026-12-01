import type { ReactNode } from 'react';
import { renderHook } from '@testing-library/react-native';
import type { FormationPresentationState, UniverseSceneState } from '@knowscroll/client-core';
import { createSkyBirth, SkyBirthContext } from './sky-birth';
import { useBirthHold } from './use-birth-hold';

/** A scene read holding these stars, each with one planet. */
const read = (stars: readonly string[]): UniverseSceneState =>
  ({
    geography: {
      objects: stars.flatMap((star) => [
        { id: star, kind: 'system', parent: { id: 'u' } },
        { id: `${star}-planet`, kind: 'planet', parent: { id: star } },
      ]),
    },
    sky: undefined,
    loadedSystemIds: undefined,
  }) as unknown as UniverseSceneState;

const story = { status: 'idle', fact: undefined } as unknown as FormationPresentationState;
const formation = {
  getState: () => story,
  subscribe: () => () => undefined,
};
const where = { stop: 'universe', systemId: null } as const;

describe('the stage’s hold, told to the screen', () => {
  it('says which places it holds back, and none once the stage goes', async () => {
    const store = createSkyBirth(formation);
    const wrapper = ({ children }: { children: ReactNode }) => (
      <SkyBirthContext value={store}>{children}</SkyBirthContext>
    );
    const view = await renderHook(({ stars }: { stars: readonly string[] }) => useBirthHold(read(stars), where, true), {
      wrapper,
      initialProps: { stars: ['s0'] },
    });
    expect(store.getState().held.size).toBe(0);
    // A star the stage had not drawn before appears: it is held, with its planet, out of the header's counts.
    await view.rerender({ stars: ['s0', 's9'] });
    expect([...store.getState().held].sort()).toEqual(['s9', 's9-planet']);
    await view.unmount();
    expect(store.getState().held.size).toBe(0);
  });
});
