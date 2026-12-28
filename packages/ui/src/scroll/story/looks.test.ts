import { coverOpacity, quoteLook, shareGoal, shareOpacity } from './looks';

test('the title is whole on the cover and gone before the first paragraph rests', () => {
  expect(coverOpacity(0)).toBe(1);
  expect(coverOpacity(0.7)).toBe(0);
});

test('a resting quotation stands still with every word lit and its author named', () => {
  expect(quoteLook(4, 3, 24)).toEqual({ opacity: 1, drop: 0, lit: 24, byOpacity: 1 });
});

test('a quotation is not there while another paragraph is read', () => {
  expect(quoteLook(3, 3, 24).opacity).toBe(0);
  expect(quoteLook(5, 3, 24).opacity).toBe(0);
});

test('the slider is there while its paragraph is read, and the picture walks to the second share', () => {
  expect(shareOpacity(4, 3)).toBe(1);
  expect(shareOpacity(3.5, 3)).toBe(0);
  expect(shareOpacity(4.5, 3)).toBe(0);
  expect(shareGoal(3.9, 3)).toBe(0);
  expect(shareGoal(4, 3)).toBe(1);
});
