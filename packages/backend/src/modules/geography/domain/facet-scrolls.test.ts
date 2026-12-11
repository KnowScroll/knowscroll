import { describe, expect, it } from 'vitest';
import { boundedFacetScrolls, provedReadUnits, type ProvedSupport } from './facet-scrolls.js';

const FACET = { topicId: 'earth.seasons', facetId: 'earth.seasons.axial-tilt' };
const support = (unit: string, overrides: Partial<ProvedSupport> = {}): ProvedSupport => ({
  ...FACET,
  meaningSha256: 'meaning',
  explanationUnitId: unit,
  ...overrides,
});
const accepts = (meaning: string) => meaning === 'meaning';

describe('provedReadUnits', () => {
  it('keeps the proved units in the order they were first read', () => {
    const supports = [support('c'), support('a'), support('b')];
    expect(provedReadUnits(['b', 'a', 'c'], supports, FACET, accepts)).toEqual(['b', 'a', 'c']);
  });

  it('drops an index key the trusted read did not prove', () => {
    expect(provedReadUnits(['a', 'b', 'c'], [support('a'), support('c')], FACET, accepts)).toEqual(['a', 'c']);
    expect(provedReadUnits(['a'], [], FACET, accepts)).toEqual([]);
  });

  it('drops a support of another topic or facet, and one whose meaning the catalogue no longer accepts', () => {
    const supports = [
      support('a', { facetId: 'earth.seasons.hemispheres' }),
      support('b', { topicId: 'earth.tides' }),
      support('c', { meaningSha256: 'older-meaning' }),
      support('d'),
    ];
    expect(provedReadUnits(['a', 'b', 'c', 'd'], supports, FACET, accepts)).toEqual(['d']);
  });

  it('lists a unit once however many supports prove it', () => {
    const supports = [support('a'), support('a', { meaningSha256: 'older-meaning' })];
    expect(provedReadUnits(['a', 'a'], supports, FACET, accepts)).toEqual(['a']);
  });
});

describe('boundedFacetScrolls', () => {
  const scrolls = Array.from({ length: 30 }, (_, n) => ({
    assetId: `asset-${String(n)}`,
    title: `Title ${String(n)}`,
  }));

  it('keeps the first scrolls given, in order, up to the bound', () => {
    const listed = boundedFacetScrolls(scrolls, 24, 240);
    expect(listed).toHaveLength(24);
    expect(listed.map((scroll) => scroll.assetId)).toEqual(scrolls.slice(0, 24).map((scroll) => scroll.assetId));
  });

  it('keeps a shorter list whole and cuts a long title', () => {
    expect(boundedFacetScrolls(scrolls.slice(0, 2), 24, 240)).toEqual(scrolls.slice(0, 2));
    expect(boundedFacetScrolls([{ assetId: 'a', title: 'x'.repeat(300) }], 24, 240)[0]!.title).toHaveLength(240);
  });

  it('returns only the address and the title of each Scroll', () => {
    const listed = boundedFacetScrolls([{ assetId: 'a', title: 'T', explanationUnitId: 'unit-1' } as never], 24, 240);
    expect(Object.keys(listed[0]!).sort()).toEqual(['assetId', 'title']);
  });
});
