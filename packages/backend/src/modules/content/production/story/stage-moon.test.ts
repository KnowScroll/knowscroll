import { describe, expect, it } from 'vitest';
import { moonOf } from './stage-moon.js';

describe('the moon in the sky of a night', () => {
  const STORY = 'The storm came with the full moon. The next night they counted the ships.';
  it('is the one the page tells of, whatever the writer chose', () => {
    expect(moonOf(undefined, 'It was a full moon.', STORY)).toBe('full');
    expect(moonOf('crescent', 'Two full moons went by.', STORY)).toBe('full');
    expect(moonOf('full', 'A thin moon hung over the bay.', STORY)).toBe('crescent');
    expect(moonOf('crescent', 'They left on a moonless night.', STORY)).toBe('none');
  });
  it.each([
    'The moon was full, and the ship lay still.',
    'A full, bright moon rose.',
    'They sailed under a full harvest moon.',
  ])('is full in "%s"', (page) => {
    expect(moonOf('crescent', page, STORY)).toBe('full');
  });
  it.each([
    'It was not a full moon.',
    'It was not quite a full moon.',
    'It was no longer a full moon.',
    'The moon was full of holes.',
    'The moon was new.',
    'The boat was full and the moon was thin.',
  ])('is not full in "%s"', (page) => {
    expect(moonOf('crescent', page, STORY)).not.toBe('full');
  });
  it.each([
    'At full moon and at new moon the sea climbs highest.',
    'Near new and full moon, high water rises higher.',
    'The moon is full or new, and the sea climbs.',
    'At full moon, and again at the half-moon.',
  ])('is none where the page tells of two: "%s"', (page) => {
    expect(moonOf(undefined, page, STORY)).toBe('none');
  });
  it('is none on a page that says nothing, in a story that turns on the moon', () => {
    expect(moonOf(undefined, 'The next night they counted the ships.', STORY)).toBe('none');
    expect(moonOf('crescent', 'The next night they counted the ships.', STORY)).toBe('none');
    expect(moonOf('full', 'The next night they counted the ships.', STORY)).toBe('full');
  });
  it('is left alone in every other story', () => {
    const other = 'The moon lit the road.';
    expect(moonOf(undefined, other, other)).toBeUndefined();
    expect(moonOf('none', other, other)).toBe('none');
  });
});
