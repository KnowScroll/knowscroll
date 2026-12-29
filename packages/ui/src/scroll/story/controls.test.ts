import { controlsAfterScroll, controlsAtStart, controlsSet } from './controls';

const scroll = (moves: readonly number[], from = controlsAtStart) => moves.reduce(controlsAfterScroll, from);

test('reading on hides the controls after a few pixels', () => {
  expect(scroll([3, 3]).shown).toBe(true);
  expect(scroll([3, 3, 1]).shown).toBe(false);
});

test('going back a little brings them, a trembling thumb does not', () => {
  const hidden = scroll([40]);
  expect(scroll([-20], hidden).shown).toBe(false);
  expect(scroll([-20, -7], hidden).shown).toBe(true);
  expect(scroll([-20, 2, -20], hidden).shown).toBe(false);
});

test('a tap or the keyboard sets them, and the next move is counted from there', () => {
  expect(controlsSet(true)).toEqual({ shown: true, run: 0 });
  expect(scroll([7], controlsSet(true)).shown).toBe(false);
});
