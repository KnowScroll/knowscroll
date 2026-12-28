import { createPlace } from './place';

it('keeps the place it was opened at until the reader moves on their own', () => {
  const place = createPlace(3);
  place.put(900);
  expect([place.top(), place.kept()]).toEqual([900, 3]);
  place.letGo();
  expect(place.kept()).toBeNull();
});

it('takes a move of the reader for the controls, and not a move of the page itself', () => {
  const place = createPlace(0);
  place.put(500);
  expect(place.moved(500)).toBe(true);
  expect(place.moved(520)).toBe(false);
  place.showControls(true);
  expect(place.moved(522)).toBe(true);
});

it('stops a glide for a hand, once, and does not take the rest of that glide for a move of the reader', () => {
  const place = createPlace(0);
  expect(place.taken()).toBe(false);
  place.glides();
  expect(place.moved(200)).toBe(false);
  expect([place.taken(), place.taken()]).toEqual([true, false]);
  place.glides();
  expect([place.taken(), place.taken()]).toEqual([true, false]);
  place.showControls(true);
  expect(place.moved(240)).toBe(true);
  expect(place.moved(250)).toBe(false);
});
