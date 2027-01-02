import { STAGE_WIDTH } from '@knowscroll/scroll-model/stage';
import { story } from '@knowscroll/design-tokens';
import { frameOf, textWidth } from './frame';

test('the tokens and the picture agree about the width of a picture', () => {
  expect(story.units).toBe(STAGE_WIDTH);
});

test('on a phone the picture fills the page from side to side with the words under it', () => {
  const frame = frameOf(360, 692);
  expect(frame).toMatchObject({ beside: false, picture: { width: 360, inset: 0 }, words: { left: 0, width: 360 } });
  expect(textWidth(frame)).toBe(308);
});

test('a tablet that stands up is a large phone, with a column of words in the middle', () => {
  const frame = frameOf(768, 1024);
  expect(frame.beside).toBe(false);
  expect(frame.picture.inset).toBe(0);
  expect(frame.words.left).toBeCloseTo((768 - frame.words.width) / 2);
});

test.each([
  [900, 1200],
  [1280, 820],
  [1192, 820],
  [844, 390],
  // The same phone with the rail and the side column, and a small phone on its side with the rail.
  [556, 390],
  [492, 320],
  [2560, 1300],
])('at %i by %i the picture stands beside the words and nothing overlaps', (width, height) => {
  const { beside, picture, words } = frameOf(width, height);
  expect(beside).toBe(true);
  expect(words.left).toBeGreaterThanOrEqual(picture.width);
  expect(words.left + words.width).toBeLessThanOrEqual(width);
  expect(words.width).toBeGreaterThanOrEqual(300);
  expect(picture.width / height).toBeLessThanOrEqual(0.75);
});

test('a small low window keeps the words over the whole width', () => {
  expect(frameOf(320, 256).beside).toBe(false);
});
