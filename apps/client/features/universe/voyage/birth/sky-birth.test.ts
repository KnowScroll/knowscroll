import type { FormationPresentationFact } from '@knowscroll/contracts';
import type { FormationPresentationState } from '@knowscroll/client-core';
import { createSkyBirth } from './sky-birth';

const fact = { transitionId: 't1' } as FormationPresentationFact;
const formation = {
  getState: () => ({ fact }) as unknown as FormationPresentationState,
  subscribe: () => () => undefined,
};

describe('where a story is told', () => {
  it('is the card without a stage, and the sky where the stage says yes, decided once', () => {
    const store = createSkyBirth(formation);
    expect(store.modeFor(fact)).toBe('card');
    expect(store.modeOf('t1')).toBe('card');
    const other = createSkyBirth(formation);
    other.setStage({ canPlay: () => true });
    expect(other.modeFor(fact)).toBe('sky');
    other.setStage({ canPlay: () => false });
    expect(other.modeFor(fact)).toBe('sky');
  });

  it('decides nothing while the stage says wait (a new star its groups read lacks), and decides when it answers', () => {
    const store = createSkyBirth(formation);
    let answer: boolean | 'wait' = 'wait';
    store.setStage({ canPlay: () => answer });
    expect(store.modeFor(fact)).toBe('pending');
    expect(store.modeOf('t1')).toBeNull();
    // The star arrives in a read that came meanwhile: the story is asked about again and plays in the sky for good.
    answer = true;
    expect(store.modeFor(fact)).toBe('sky');
    answer = false;
    expect(store.modeFor(fact)).toBe('sky');
  });

  it('gives the card for good when the wait runs out', () => {
    const store = createSkyBirth(formation);
    let answer: boolean | 'wait' = 'wait';
    store.setStage({ canPlay: () => answer });
    expect(store.modeFor(fact)).toBe('pending');
    answer = false;
    expect(store.modeFor(fact)).toBe('card');
  });

  it('tells readers to ask again when the stage’s answer may have changed', () => {
    const store = createSkyBirth(formation);
    const heard = jest.fn();
    store.subscribe(heard);
    store.reconsider();
    expect(heard).toHaveBeenCalledTimes(1);
    expect(store.getState().decided).toBe(1);
  });
});
