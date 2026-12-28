import { wayOfKey, waysOf, type PartsBeside, type Place, type Way } from './ways';

const WAYS: readonly Way[] = ['up', 'down', 'left', 'right'];
const both: PartsBeside = { next: 'Part 3', previous: 'Part 1' };
const alone: PartsBeside = { next: undefined, previous: undefined };

/** One row of the table: the move of each direction, or the word of its soft edge. */
const row = (place: Place): readonly string[] =>
  WAYS.map((way) => waysOf(place)[way]).map(({ move, word }) => move ?? word);

describe('where a swipe leads', () => {
  test.each<[string, Place, readonly string[]]>([
    [
      'a Reel in the middle of a series',
      { on: 'reel', before: 'topic-before', parts: both },
      ['next-topic', 'topic-before', 'next-part', 'previous-part'],
    ],
    [
      'the first Reel, of one part',
      { on: 'reel', before: undefined, parts: alone },
      ['next-topic', 'You started here', 'Just the one part', 'Just the one part'],
    ],
    [
      'a Reel opened from a thread',
      { on: 'reel', before: 'back', parts: both },
      ['next-topic', 'back', 'next-part', 'previous-part'],
    ],
    [
      'the first Part of a series',
      { on: 'reel', before: 'topic-before', parts: { next: 'Part 2', previous: undefined } },
      ['next-topic', 'topic-before', 'next-part', 'This is where it starts'],
    ],
    [
      'the last Part of a series',
      { on: 'reel', before: 'topic-before', parts: { next: undefined, previous: 'Part 2' } },
      ['next-topic', 'topic-before', 'That was the last part', 'previous-part'],
    ],
    [
      'a cover in the feed',
      { on: 'cover', hasBefore: true },
      ['next-topic', 'topic-before', 'Open it first', 'Open it first'],
    ],
    [
      'the first cover',
      { on: 'cover', hasBefore: false },
      ['next-topic', 'You started here', 'Open it first', 'Open it first'],
    ],
    [
      'a cover that knows its parts',
      { on: 'cover', hasBefore: false, parts: { next: 'Part 2', previous: undefined } },
      ['next-topic', 'You started here', 'next-part', 'This is where it starts'],
    ],
    [
      'inside a Scroll',
      { on: 'scroll', next: 'Something new', hasBack: true, parts: both },
      ['onwards', 'back', 'next-part', 'previous-part'],
    ],
    [
      'a Scroll opened from a thread, with nothing after it',
      { on: 'scroll', next: undefined, hasBack: true, parts: both },
      ['That was the end', 'back', 'next-part', 'previous-part'],
    ],
    [
      'a Scroll of one part, opened from a link',
      { on: 'scroll', next: 'Something new', hasBack: true, parts: alone },
      ['onwards', 'back', 'Just the one part', 'Just the one part'],
    ],
    [
      'a Scroll that is only looked at',
      { on: 'scroll', next: undefined, hasBack: false, parts: alone },
      ['That was the end', 'You started here', 'Just the one part', 'Just the one part'],
    ],
  ])('%s', (_, place, expected) => {
    expect(row(place)).toEqual(expected);
  });

  test('a part is called by its own name', () => {
    expect(waysOf({ on: 'reel', before: 'topic-before', parts: both }).left.word).toBe('Part 3');
    expect(waysOf({ on: 'scroll', next: 'Something new', hasBack: true, parts: both }).right.word).toBe('Part 1');
  });
});

test('the arrows, J and K go where the finger pushes the page', () => {
  expect(['ArrowDown', 'j', 'J', 'ArrowUp', 'k', 'K', 'ArrowRight', 'ArrowLeft'].map(wayOfKey)).toEqual([
    'up',
    'up',
    'up',
    'down',
    'down',
    'down',
    'left',
    'right',
  ]);
  expect(wayOfKey('Enter')).toBeUndefined();
});
