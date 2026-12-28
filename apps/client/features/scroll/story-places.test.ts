import manchester from '@knowscroll/ui/stories/manchester.json';
import { momentOfPlace, whyNoMomentAt } from './scroll-moment';
import { isStory, placeIn, positionIds, type OpenedScrollFolio } from './scroll-session';
import { arrivalFoot, storyFoot } from './story-foot';

const paragraphs = manchester.paragraphs;
const opened = {
  exposureId: 'exposure',
  assetId: 'asset',
  assetRevision: 2,
  degradedEssential: [],
  document: manchester,
  earlierParts: [
    { partId: 'beat-7', paragraphId: 'p3' },
    { partId: 'beat-9', paragraphId: null },
  ],
} as unknown as OpenedScrollFolio;

describe('the places of a scroll-document.v4', () => {
  it('are its paragraphs, in order', () => {
    expect(isStory(opened)).toBe(true);
    expect(positionIds(opened)).toEqual(paragraphs.map(({ id }) => id));
  });

  it('are found by the name an earlier revision gave them, and an unknown or removed one opens the Scroll at its start', () => {
    expect(placeIn(opened, 'p2')).toBe('p2');
    expect(placeIn(opened, 'beat-7')).toBe('p3');
    expect(placeIn(opened, 'beat-9')).toBeUndefined();
    expect(placeIn(opened, 'nobody')).toBeUndefined();
    expect(placeIn(opened, undefined)).toBeUndefined();
  });

  it('can each be shared as a moment, word for word; the cover cannot', () => {
    for (const { id, text } of paragraphs) expect(momentOfPlace(opened, id)).toEqual({ stopId: id, quote: text });
    expect(whyNoMomentAt(opened, 'p1')).toBeUndefined();
    expect(whyNoMomentAt(opened, undefined)).toBe('no_stop');
    expect(whyNoMomentAt(opened, 'beat-7')).toBe('no_stop');
  });
});

it('the cover says how long it takes, which Part it is, and that the place left is kept', () => {
  expect(storyFoot(0.2)).toBe('1 min');
  expect(storyFoot(2.6, 'Part 2 of 3')).toBe('3 min · Part 2 of 3');
  expect(arrivalFoot({ part: 'Part 2', from: 'Part 1' })).toBe('Part 2 · your place in Part 1 is kept');
});
