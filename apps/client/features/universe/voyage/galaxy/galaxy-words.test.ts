import type { SceneDescriptor } from '@knowscroll/scene-core';
import type { UniverseIndex, UniverseView } from '../../universe-layout';
import { galaxyWords } from './galaxy-words';

const place = (objectId: string, label: string, parentId: string) => ({ objectId, label, parentId }) as SceneDescriptor;
const system = place('g', 'Machine learning', 'u');
const topic = place('t', 'Training', 'g');
const facet = place('f', 'Gradient descent', 't');
const index = {
  byId: new Map([system, topic, facet].map((each) => [each.objectId, each])),
  planets: new Map([['g', [topic, place('t2', 'Attention', 'g')]]]),
  regions: new Map([['t', [facet]]]),
} as unknown as UniverseIndex;
const galaxies = new Set(['g']);

describe('the words inside a galaxy', () => {
  it('names the galaxy and what turns round the black hole, and where Back goes', () => {
    expect(galaxyWords({ kind: 'system', system }, galaxies, false, index, 'Minds')).toEqual({
      title: 'Machine learning',
      line: 'A galaxy · 2 stars turning round one black hole',
      back: 'Minds',
    });
  });

  it('names the heart, which Back leaves for the galaxy', () => {
    expect(galaxyWords({ kind: 'system', system }, galaxies, true, index, 'Minds')).toEqual({
      title: 'The heart of Machine learning',
      line: 'At the event horizon',
      back: 'Machine learning',
    });
  });

  it('names a topic as a star of the galaxy, and a facet as a planet of the star', () => {
    expect(galaxyWords({ kind: 'planet', planet: topic, landed: false }, galaxies, false, index, 'Minds')).toEqual({
      title: 'Training',
      line: 'A star in Machine learning · 1 planet',
      back: 'Machine learning',
    });
    const region: UniverseView = { kind: 'planet', planet: topic, landed: true, selectedRegion: facet };
    expect(galaxyWords(region, galaxies, false, index, 'Minds')).toEqual({
      title: 'Gradient descent',
      line: 'A planet of Training',
      back: 'Training',
    });
  });

  it('says nothing for a place that is no part of a galaxy', () => {
    expect(galaxyWords({ kind: 'universe' }, galaxies, false, index, 'Minds')).toBeUndefined();
    expect(galaxyWords({ kind: 'system', system }, new Set(), false, index, 'Minds')).toBeUndefined();
    expect(
      galaxyWords({ kind: 'planet', planet: topic, landed: false }, new Set(['other']), false, index, 'M'),
    ).toBeUndefined();
  });
});
