import { describe, expect, it } from 'vitest';
import { MANCHESTER } from '../../../../../scroll-model/src/scroll/test-support/manchester.js';
import { fixtureSnapshot } from '../public.js';
import { topicIdsOf } from './library-passages.js';
import { proseBlocksOf } from './prose-blocks.js';

describe('the prose of a stored Scroll, for what a room’s residents say', () => {
  it('gives one block per paragraph, its text', () => {
    expect(proseBlocksOf(MANCHESTER)).toEqual(
      MANCHESTER.paragraphs.map((paragraph) => ({ blockId: paragraph.id, text: paragraph.text })),
    );
  });

  it('gives nothing for a Scroll in a format of the past, nor for a document that does not parse', () => {
    for (const document of [
      { ...MANCHESTER, schemaVersion: 'scroll-document.v3' },
      { ...MANCHESTER, paragraphs: 'nope' },
      null,
    ])
      expect(proseBlocksOf(document)).toEqual([]);
  });
});

describe('the topics a library topic covers in one release of the catalogue (#674)', () => {
  const concepts = [
    { id: 'earth', parent: null },
    { id: 'earth.tides', parent: 'earth', facets: ['earth.tides.forcing', 'earth.tides.coasts'] },
    { id: 'earth.seasons', parent: 'earth', facets: ['earth.seasons.tilt', 'earth.seasons.limits'] },
    { id: 'earth.volcanoes', parent: 'earth', facets: ['earth.volcanoes.magma', 'earth.volcanoes.plates'] },
  ];

  it('is the servable planets of a system, and a servable planet itself', () => {
    const catalogue = fixtureSnapshot(concepts);
    expect(topicIdsOf(catalogue, { kind: 'system', id: 'earth' })).toEqual([
      'earth.tides',
      'earth.seasons',
      'earth.volcanoes',
    ]);
    expect(topicIdsOf(catalogue, { kind: 'planet', id: 'earth.tides' })).toEqual(['earth.tides']);
  });

  it('covers nothing for a planet that is retired or still waits for released supply, nor for one that is not there', () => {
    const catalogue = fixtureSnapshot(concepts, 1, { retired: ['earth.tides'], waiting: ['earth.volcanoes'] });
    expect(topicIdsOf(catalogue, { kind: 'planet', id: 'earth.tides' })).toEqual([]);
    expect(topicIdsOf(catalogue, { kind: 'planet', id: 'earth.volcanoes' })).toEqual([]);
    expect(topicIdsOf(catalogue, { kind: 'planet', id: 'earth.nothing' })).toEqual([]);
    expect(topicIdsOf(catalogue, { kind: 'system', id: 'earth' })).toEqual(['earth.seasons']);
  });
});
