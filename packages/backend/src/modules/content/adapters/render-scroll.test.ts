import { describe, expect, it } from 'vitest';
import { canReadScroll } from './render-scroll.js';

describe('whether a client can be given a Scroll', () => {
  it('says yes to a client that declares it, whatever else an installed app declares', () => {
    expect(canReadScroll({ documentSchemas: ['scroll-document.v4'], blocks: {} })).toBe(true);
    const older = { documentSchemas: ['scroll-document.v3', 'scroll-document.v4'], blocks: { paragraph: [1] } };
    expect(canReadScroll({ ...older, pictureKinds: ['chart', 'future'], livePictures: 1 })).toBe(true);
  });

  it('says no to a client that knows only the formats of the past, and to words that are no capabilities', () => {
    expect(canReadScroll({ documentSchemas: ['scroll-document.v1', 'scroll-document.v3'], blocks: {} })).toBe(false);
    for (const nothing of [null, 'everything', { documentSchemas: [], blocks: {} }])
      expect(canReadScroll(nothing)).toBe(false);
  });
});
