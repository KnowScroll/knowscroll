import { describe, expect, it } from 'vitest';
import { RECIPE_KEYS } from '../domain/library/index.js';
import {
  parseProductionRecipe,
  parseScrollTopic,
  productionVersionOf,
  requestBoundOf,
  SCROLL_PRODUCTION_V4_VERSION,
  STORY_REQUEST_BOUND,
} from './topics.js';
import { satisfiesPlan } from '../adapters/production-state.js';

const stored = 'gen-heart-valves-and-blood-flow-1a2b3c4d';

/** What the job queue and the job table decide from a recipe key alone, with no database: a stored recipe becomes a story like any other (D-526). */
describe('production keys of stored recipes (D-412, #781)', () => {
  it('makes a story of a stored recipe, with the version and the request bound of one', () => {
    expect(productionVersionOf(stored)).toBe(SCROLL_PRODUCTION_V4_VERSION);
    expect(requestBoundOf(stored)).toBe(STORY_REQUEST_BOUND);
    expect(satisfiesPlan(stored, 'scroll-document.v4')).toBe(true);
    expect(satisfiesPlan(stored, 'scroll-document.v3')).toBe(false);
  });

  it('decides the same for every stored key, whatever its row holds (the key alone is enough)', () => {
    for (const key of ['gen-a-11111111', 'gen-how-the-sea-rises-twice-a-day-aabbccdd']) {
      expect(productionVersionOf(key)).toBe(SCROLL_PRODUCTION_V4_VERSION);
      expect(requestBoundOf(key, 'story', 'question')).toBe(STORY_REQUEST_BOUND);
    }
  });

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
