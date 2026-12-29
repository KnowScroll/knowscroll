import { describe, expect, it } from 'vitest';
import { SCROLL_FORMATS } from '../public.js';
import { satisfiesPlan } from './production-state.js';

const formatsThatSatisfy = (recipe: string) => SCROLL_FORMATS.filter((format) => satisfiesPlan(recipe, format));

describe('which document a recipe must have to count as published', () => {
  it('asks every recipe, of the code or stored, for a story: an older Scroll does not stand for it (D-526)', () => {
    expect(formatsThatSatisfy('exoplanet-kinds')).toEqual(['scroll-document.v4']);
    expect(formatsThatSatisfy(`gen-${'a'.repeat(8)}`)).toEqual(['scroll-document.v4']);
  });

  it('lets any admitted Scroll satisfy an order', () => {
    expect(formatsThatSatisfy(`order-${'a'.repeat(32)}`)).toEqual([...SCROLL_FORMATS]);
  });
});
