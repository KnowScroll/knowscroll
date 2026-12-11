import newKinds from '@knowscroll/scroll-model/fixtures/pictures/new-kinds-v3-ci.json';
import { DRAWN_NEW_KINDS, newKindSamples, statesOfBeats } from './new-kind-samples';

describe('the newer kinds on the pictures board', () => {
  it('has every real sample of a kind with a drawer, then the authored ones, each key once', () => {
    const real = newKinds.samples.filter((sample) => (DRAWN_NEW_KINDS as readonly string[]).includes(sample.kind));
    expect(real.length).toBeGreaterThanOrEqual(2 * DRAWN_NEW_KINDS.length);
    expect(newKindSamples.filter((sample) => sample.origin === 'published').map((sample) => sample.key)).toEqual(
      real.map((sample) => sample.key),
    );
    const authoredKinds = newKindSamples.filter((sample) => sample.origin === 'authored').map((s) => s.picture.kind);
    for (const kind of DRAWN_NEW_KINDS) expect(authoredKinds).toContain(kind);
    expect(new Set(newKindSamples.map((sample) => sample.key)).size).toBe(newKindSamples.length);
  });

  it('draws a plate for each change of state in reading order: a paragraph that keeps the state adds none', () => {
    expect(
      statesOfBeats([{ state: {} }, { state: { upTo: 1 } }, { state: { upTo: 1 } }, { state: { upTo: 2 } }]),
    ).toEqual([{}, { upTo: 1 }, { upTo: 2 }]);
    expect(statesOfBeats([])).toEqual([{}]);
    // a state that comes back is a new plate: the reader goes back to it
    expect(statesOfBeats([{ state: { upTo: 1 } }, { state: { upTo: 2 } }, { state: { upTo: 1 } }])).toHaveLength(3);
  });
});
