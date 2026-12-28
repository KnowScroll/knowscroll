import { LIGHTS, PLACE_NAMES } from '@knowscroll/scroll-model/stage';
import { describe, expect, it } from 'vitest';
import { CheckingPen, type KnownSprites } from '../test-support/checking-pen.js';
import { PLACE_ART } from './index.js';
import { PALETTES } from './palette.js';

describe('the drawings of places', () => {
  const known: KnownSprites = new Map();

  it.each(PLACE_NAMES.filter((name) => PLACE_ART[name] !== undefined))('draws %s in every light', (name) => {
    const art = PLACE_ART[name];
    for (const light of LIGHTS)
      for (const [pan, time] of [
        [0, 0],
        [213.4, 5.2],
        [-90, 77],
      ] as const) {
        const pen = new CheckingPen(known);
        const view = { light, palette: PALETTES[light], pan, time, above: 412 };
        art?.back(pen, view);
        art?.scenery?.(pen, view);
        art?.front?.(pen, view);
        expect(pen.finish()).toEqual([]);
      }
  });
});
