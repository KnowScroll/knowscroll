import { describe, expect, it } from 'vitest';
import { closenessKey, isClosenessScore, SYSTEM_CLOSENESS } from './closeness.js';
import { LIBRARY_SYSTEMS } from './index.js';

describe('the closeness scores between the library plan systems (#871)', () => {
  const ids = LIBRARY_SYSTEMS.map((system) => system.id);
  const held = new Set(ids);

  it('holds exactly one score for every pair of systems, so a new system must bring its scores', () => {
    const expected = ids.flatMap((x, at) => ids.slice(at + 1).map((y) => closenessKey(x, y)));
    const given = SYSTEM_CLOSENESS.map((pair) => closenessKey(pair.a, pair.b));
    expect([...given].sort()).toEqual([...expected].sort());
    expect(new Set(given).size).toBe(given.length);
  });

  it('names only systems the plan holds, ids sorted within each pair', () => {
    for (const { a, b } of SYSTEM_CLOSENESS) {
      expect(held.has(a), a).toBe(true);
      expect(held.has(b), b).toBe(true);
      expect(a < b, `${a} < ${b}`).toBe(true);
    }
  });

  it('scores each pair from 0 to 1 with at most three decimals', () => {
    for (const pair of SYSTEM_CLOSENESS) expect(isClosenessScore(pair.score), `${pair.a} ${pair.b}`).toBe(true);
  });

  it('refuses a score the table would not accept', () => {
    for (const bad of [-0.001, 1.001, Number.NaN, 0.1234]) expect(isClosenessScore(bad)).toBe(false);
    for (const good of [0, 0.05, 0.9, 1]) expect(isClosenessScore(good)).toBe(true);
  });
});
