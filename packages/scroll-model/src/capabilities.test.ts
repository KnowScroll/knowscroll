import { describe, expect, it, vi } from 'vitest';
import { ClientCapabilities, parseCapabilities } from './index.js';
import { fastestMs } from './test-support/timing.js';

const TODAY = { documentSchemas: ['scroll-document.v4', 'reel-document.v1'], blocks: {}, catalogue: 3 };

describe('what a client says it can open', () => {
  it('is accepted from the app of today and from an installed app of before', () => {
    expect(parseCapabilities(TODAY)).toEqual(TODAY);
    const before = {
      documentSchemas: ['scroll-document.v3'],
      blocks: { paragraph: [1], chart: [1, 2] },
      pictureKinds: ['scale', 'a-kind-nobody-knows'],
      livePictures: 1,
    };
    expect(parseCapabilities(before)).toEqual(before);
  });

  it('is refused when it is anything else', () => {
    for (const bad of [
      'everything',
      null,
      { ...TODAY, documentSchemas: [] },
      { ...TODAY, blocks: { Chart: [1] } },
      { ...TODAY, blocks: { chart: [0] } },
      { ...TODAY, livePictures: 2 },
      { ...TODAY, catalogue: 0 },
      { ...TODAY, catalogue: 'all' },
      { ...TODAY, more: true },
    ])
      expect(parseCapabilities(bad), JSON.stringify(bad)).toBeUndefined();
  });

  it('refuses a huge set of block names before the schema looks at one', () => {
    const blocks = Object.fromEntries(Array.from({ length: 200_000 }, (_, index) => [`type-${String(index)}`, [1]]));
    const schema = vi.spyOn(ClientCapabilities, 'safeParse');
    try {
      expect(parseCapabilities({ ...TODAY, blocks })).toBeUndefined();
      expect(schema).not.toHaveBeenCalled();
      expect(fastestMs(() => parseCapabilities({ ...TODAY, blocks }))).toBeLessThan(100);
    } finally {
      schema.mockRestore();
    }
  });
});
