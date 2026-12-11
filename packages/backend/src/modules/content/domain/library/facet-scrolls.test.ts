import { describe, expect, it } from 'vitest';
import { splitFacetScrolls, type ReleasedFacetScroll } from './facet-scrolls.js';

const scroll = (n: number, unit = `unit-${String(n)}`, meaningSha256 = 'm'): ReleasedFacetScroll => ({
  assetId: `asset-${String(n)}`,
  explanationUnitId: unit,
  title: `Title ${String(n)}`,
  meaningSha256,
});
const accepts = (meaning: string) => meaning === 'm';

describe('a facet’s released Scrolls, split by what the reader read (#977)', () => {
  it('names the Scrolls of the units read, in the order given, and says there is more when another unit is released', () => {
    const released = [scroll(1), scroll(2), scroll(3)];
    expect(splitFacetScrolls(released, ['unit-3', 'unit-1'], accepts)).toEqual({
      read: [
        { explanationUnitId: 'unit-3', assetId: 'asset-3', title: 'Title 3' },
        { explanationUnitId: 'unit-1', assetId: 'asset-1', title: 'Title 1' },
      ],
      hasUnread: true,
    });
  });

  it('says nothing more once every released unit is read', () => {
    const released = [scroll(1), scroll(2)];
    expect(splitFacetScrolls(released, ['unit-1', 'unit-2'], accepts)).toMatchObject({ hasUnread: false });
  });

  it('reads an empty facet and an unread facet as nothing read', () => {
    expect(splitFacetScrolls([], [], accepts)).toEqual({ read: [], hasUnread: false });
    expect(splitFacetScrolls([scroll(1)], [], accepts)).toEqual({ read: [], hasUnread: true });
  });

  it('never names an unread Scroll: the answer holds only the units read', () => {
    const released = [scroll(1), scroll(2), scroll(3)];
    const answer = splitFacetScrolls(released, ['unit-2'], accepts);
    expect(JSON.stringify(answer)).not.toMatch(/unit-1|unit-3|asset-1|asset-3|Title 1|Title 3/);
    expect(Object.keys(answer).sort()).toEqual(['hasUnread', 'read']);
  });

  it('leaves out a unit that was read but has no released Scroll, and counts no unit that has none', () => {
    expect(splitFacetScrolls([scroll(1)], ['unit-9', 'unit-1'], accepts)).toEqual({
      read: [{ explanationUnitId: 'unit-1', assetId: 'asset-1', title: 'Title 1' }],
      hasUnread: false,
    });
  });

  it('ignores a binding whose pinned meaning the catalogue no longer accepts', () => {
    const released = [scroll(1), scroll(2, 'unit-2', 'old-meaning')];
    expect(splitFacetScrolls(released, ['unit-1'], accepts)).toEqual({
      read: [{ explanationUnitId: 'unit-1', assetId: 'asset-1', title: 'Title 1' }],
      hasUnread: false,
    });
    expect(splitFacetScrolls(released, ['unit-2'], accepts)).toEqual({ read: [], hasUnread: true });
  });

  it('counts a unit once however many Scrolls carry it, and the first row stands for it', () => {
    const twins = [scroll(1, 'unit-1'), scroll(2, 'unit-1')];
    expect(splitFacetScrolls(twins, ['unit-1', 'unit-1'], accepts)).toEqual({
      read: [{ explanationUnitId: 'unit-1', assetId: 'asset-1', title: 'Title 1' }],
      hasUnread: false,
    });
    expect(splitFacetScrolls(twins, [], accepts).hasUnread).toBe(true);
  });
});
