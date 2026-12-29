import manchester from '@knowscroll/scroll-model/fixtures/manchester.json';
import { momentOfPlace, whyNoMomentAt } from './scroll-moment';
import { placeOfAnchor, positionIds, type OpenedScroll } from './scroll-session';
import { arrivalFoot, PLACE_GONE, storyFoot } from './story-foot';

const paragraphs = manchester.paragraphs;
const opened = {
  exposureId: 'exposure',
  assetId: 'asset',
  assetRevision: 2,
  document: manchester,
  earlierParts: [
    { partId: 'beat-7', paragraphId: 'p3' },
    { partId: 'beat-9', paragraphId: null },
    { partId: 'p4', paragraphId: 'p6' },
    { partId: 'p5', paragraphId: null },
  ],
} as unknown as OpenedScroll;

describe('the places of a Scroll', () => {
  it('are its paragraphs, in order', () => {
    expect(positionIds(opened)).toEqual(paragraphs.map(({ id }) => id));
  });

  it('are found by the name an earlier revision gave them, and an unknown or removed one opens the Scroll at its start', () => {
    expect(placeOfAnchor(opened, 'p2')).toBe('p2');
    expect(placeOfAnchor(opened, 'beat-7')).toBe('p3');
    expect(placeOfAnchor(opened, 'beat-9')).toBeUndefined();
    expect(placeOfAnchor(opened, 'nobody')).toBeUndefined();
  });

  it('are never mistaken for the ones of an earlier revision that had the same id', () => {
    expect(placeOfAnchor(opened, 'p4')).toBe('p6');
    expect(placeOfAnchor(opened, 'p5')).toBeUndefined();
  });

  it('can each be shared as a moment, word for word; the cover cannot', () => {
    for (const { id, text } of paragraphs) expect(momentOfPlace(opened, id)).toEqual({ stopId: id, quote: text });
    expect(whyNoMomentAt(opened, 'p1')).toBeUndefined();
    expect(whyNoMomentAt(opened, undefined)).toBe('no_stop');
    expect(whyNoMomentAt(opened, 'beat-7')).toBe('no_stop');
  });

  it('cannot be shared as a moment when the words run past one passage', () => {
    const [first] = paragraphs;
    const long = {
      ...opened,
      document: { ...opened.document, paragraphs: [{ ...first!, text: 'a'.repeat(601) }] },
    } as OpenedScroll;
    expect(momentOfPlace(long, first!.id)).toBeUndefined();
    expect(whyNoMomentAt(long, first!.id)).toBe('too_long');
  });
});

it('the cover says how long it takes, which Part it is, and that the place left is kept', () => {
  expect(storyFoot(0.2)).toBe('1 min');
  expect(storyFoot(2.6, 'Part 2 of 3')).toBe('3 min · Part 2 of 3');
  expect(storyFoot(2.6, PLACE_GONE)).toBe('3 min · that part is gone, so start here');
  expect(arrivalFoot({ part: 'Part 2', from: 'Part 1' })).toBe('Part 2 · your place in Part 1 is kept');
});
