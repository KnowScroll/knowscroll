import { clearOf } from './teller';

test('the word shows only once the picture has left room for it, whichever way it goes', () => {
  const clear = (x: number, y: number) => clearOf({ offset: { x, y }, share: 1 }, false);
  expect(clear(0, -34)).toBe(0);
  expect(clear(0, -47)).toBe(0.5);
  expect(clear(47, 0)).toBe(0.5);
  expect(clear(-200, 0)).toBe(1);
});

test('with reduced motion the picture stands still, and the word follows the pull', () => {
  const clear = (share: number) => clearOf({ offset: { x: 200, y: 0 }, share }, true);
  expect(clear(0)).toBe(0);
  expect(clear(0.25)).toBe(0.5);
  expect(clear(0.8)).toBe(1);
});
