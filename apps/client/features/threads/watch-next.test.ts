import { askToWatch, takeAskedReel } from './watch-next';

it('hands the Reel that was asked for to its thread, once', () => {
  expect(takeAskedReel('a')).toBeUndefined();
  askToWatch('a', 'reel');
  expect(takeAskedReel('a')).toBe('reel');
  expect(takeAskedReel('a')).toBeUndefined();
});

it('forgets it when another thread is opened first', () => {
  askToWatch('a', 'reel');
  expect(takeAskedReel('b')).toBeUndefined();
  expect(takeAskedReel('a')).toBeUndefined();
});

it('forgets it after a few seconds, so nothing starts to play long after the press', () => {
  const now = jest.spyOn(Date, 'now').mockReturnValue(1_000);
  askToWatch('a', 'reel');
  now.mockReturnValue(1_000 + 10_001);
  expect(takeAskedReel('a')).toBeUndefined();
  now.mockRestore();
});
