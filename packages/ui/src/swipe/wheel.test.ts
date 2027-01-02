import { createWheel } from './wheel';

test('one roll of the wheel turns once, however long it keeps rolling', () => {
  const wheel = createWheel();
  expect([15, 15, 15, 80, 80].map((delta, index) => wheel(delta, index * 100))).toEqual([
    undefined,
    undefined,
    'up',
    undefined,
    undefined,
  ]);
  expect(wheel(-60, 2000)).toBe('down');
});

test('little moves far apart never add up', () => {
  const wheel = createWheel();
  expect([20, 20, 20, 20].map((delta, index) => wheel(delta, index * 500))).toEqual(Array(4).fill(undefined));
});
