import { story } from '@knowscroll/design-tokens';
import { fittingSize, holdLastWords, linesOf, sizeAt, widthOf } from './type-size';

test('the size follows the text size of the phone and stops at double', () => {
  expect(sizeAt('told', 1)).toBe(19);
  expect(sizeAt('told', 1.5)).toBe(23.5);
  expect(sizeAt('told', 2)).toBe(28);
  expect(sizeAt('told', 3)).toBe(28);
});

test('a short title is as large as it may be, a long one shrinks until it fits', () => {
  const room = { width: 316, height: 190 };
  const least = story.cover.leastTitle;
  expect(fittingSize('Oil', 'title', room, least, 52)).toBe(52);
  const long = 'Extraordinarily complicated lighthouse bookkeeping in Dundee';
  const size = fittingSize(long, 'title', room, least, 52);
  expect(size).toBeLessThan(45);
  expect(linesOf(long, 'title', size, room.width) * size * story.type.title.line).toBeLessThanOrEqual(room.height);
});

test('no word of a title is broken when a smaller size can hold it', () => {
  const size = fittingSize('Extraordinarily', 'title', { width: 260, height: 400 }, 20, 64);
  expect(widthOf('Extraordinarily', 'title', size)).toBeLessThanOrEqual(260);
});

test('the last two words of a title stay together where a line can hold them', () => {
  expect(holdLastWords('The money left by coach', 'title', 316, 32)).toBe('The money left by\u00A0coach');
  expect(holdLastWords('Oil', 'title', 316, 32)).toBe('Oil');
  expect(holdLastWords('Extraordinarily complicated', 'title', 316, 32)).toBe('Extraordinarily complicated');
});

test('a word that is wider than the line is counted as broken', () => {
  expect(linesOf('m'.repeat(40), 'told', 19, 308)).toBeGreaterThan(1);
});
