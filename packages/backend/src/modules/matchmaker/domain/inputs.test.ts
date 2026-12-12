import { describe, expect, it } from 'vitest';
import { INPUT_KEYS_MAX, inputsOf, type MapObject } from './inputs.js';

const planet = (meaningId: string, truthStatus: MapObject['truthStatus'] = 'factual'): MapObject => ({
  kind: 'planet',
  truthStatus,
  meaningId,
});
const star = (meaningId: string, truthStatus: MapObject['truthStatus'] = 'factual'): MapObject => ({
  kind: 'star',
  truthStatus,
  meaningId,
});

describe('what matching keeps of a person’s map', () => {
  it('keeps the library topic of each factual planet and the library system of each factual star, sorted', () => {
    const objects: MapObject[] = [
      planet('earth.oceans'),
      star('earth'),
      planet('space.black-holes'),
      star('space'),
      { kind: 'system', truthStatus: 'factual', meaningId: 'earth' },
      { kind: 'region', truthStatus: 'factual', meaningId: 'earth.oceans.currents' },
    ];
    expect(inputsOf(objects)).toEqual({
      planetKeys: ['earth.oceans', 'space.black-holes'],
      systemKeys: ['earth', 'space'],
    });
  });

  it('leaves out what a person imagined: a hypothetical planet or star is not something they read', () => {
    expect(inputsOf([planet('a.b', 'hypothetical'), star('a', 'hypothetical')])).toEqual({
      planetKeys: [],
      systemKeys: [],
    });
  });

  it('keeps each key once and at most the limit of them', () => {
    const many = Array.from({ length: INPUT_KEYS_MAX + 20 }, (_, at) => planet(`t.${String(at).padStart(4, '0')}`));
    const kept = inputsOf([planet('t.0000'), ...many]);
    expect(kept.planetKeys).toHaveLength(INPUT_KEYS_MAX);
    expect(new Set(kept.planetKeys).size).toBe(INPUT_KEYS_MAX);
  });
});
