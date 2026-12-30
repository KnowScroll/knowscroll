import fc from 'fast-check';
import { describe, expect, it } from 'vitest';
import type { MapPlace, MapStage } from '../language.js';
import { DIRECTIONS } from '../places.js';
import type { PlacedWords } from './frame.js';
import { mapAt, prepareMap } from './map.js';
import { STAGE_WIDTH, wordWidth } from './measure.js';

const mapOf = (places: Readonly<Record<string, MapPlace>>, show: readonly string[]): MapStage => ({
  kind: 'map',
  land: 'inland',
  light: 'day',
  places: { ...places },
  beats: [{ p: 'p1', show: [...show], ring: { around: show[0] ?? '', text: '12 miles around' } }],
});
const sidesOf = ({ text, x, size }: PlacedWords) => {
  const half = (wordWidth(text) * size) / 2;
  return { left: x - half, right: x + half };
};
const cover = (one: PlacedWords, other: PlacedWords): boolean => {
  const [a, b] = [sidesOf(one), sidesOf(other)];
  return a.left < b.right && b.left < a.right && one.y - one.size < other.y && other.y - other.size < one.y;
};

describe('the words of a ring', () => {
  it('stand on its lower edge', () => {
    const { ring } = mapAt(
      prepareMap(mapOf({ one: { name: 'Oslo', where: 'north', as: 'town' } }, ['one']), 'none'),
      0,
    );
    expect(ring?.words.x).toBe(ring?.x);
    expect(ring?.words.y).toBeCloseTo((ring?.y ?? 0) + (ring?.ry ?? 0) + 5);
  });
  it('never lie over the name of a place, and never leave the picture', () => {
    const place = fc.record({
      name: fc.constantFrom('Rome', 'Constantinople X', 'Washington City', 'Bor'),
      where: fc.constantFrom(...DIRECTIONS),
      far: fc.boolean(),
      as: fc.constant('town' as const),
    });
    fc.assert(
      fc.property(fc.array(place, { minLength: 1, maxLength: 6 }), (all) => {
        const places = Object.fromEntries(all.map((each, index) => [`place-${String(index)}`, each]));
        const { ring, names } = mapAt(prepareMap(mapOf(places, Object.keys(places)), 'place-0'), 0);
        if (ring === null) throw new Error('no ring');
        for (const name of names) expect(cover(ring.words, name), name.text).toBe(false);
        const { left, right } = sidesOf(ring.words);
        expect(left).toBeGreaterThanOrEqual(0);
        expect(right).toBeLessThanOrEqual(STAGE_WIDTH);
        expect(ring.words.y).toBeLessThanOrEqual(-12);
      }),
      { numRuns: 1000 },
    );
  });
});
