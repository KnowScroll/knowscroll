import { describe, expect, it } from 'vitest';
import { RECIPE_KEYS } from '../domain/library/index.js';
import { parseProductionRecipe, parseScrollTopic } from './topics.js';

const stored = 'gen-heart-valves-and-blood-flow-1a2b3c4d';

/** What the job queue and the job table decide from a recipe key alone, with no database. */
describe('production keys of stored recipes (D-412, #781)', () => {
  it('leaves a code recipe exactly as it was', () => {
    for (const key of RECIPE_KEYS) {
      expect(parseScrollTopic(key)).toBe(key);
      expect(parseProductionRecipe(key)).toBe(key);
    }
    expect(parseScrollTopic(stored)).toBeUndefined();
  });

  it('accepts a stored key by its shape and nothing else that is not a recipe', () => {
    expect(parseProductionRecipe(stored)).toBe(stored);
    expect(parseProductionRecipe('gen-')).toBeUndefined();
    expect(parseProductionRecipe('unknown-recipe')).toBeUndefined();
    expect(parseProductionRecipe(undefined)).toBeUndefined();
    expect(parseProductionRecipe('order-0123456789abcdef0123456789abcdef')).toBeUndefined();
  });
});
