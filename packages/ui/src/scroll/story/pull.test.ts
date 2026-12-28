import { endsOf, pullOf, type PullStart } from './pull';

const start: PullStart = { x: 180, y: 400, screenWidth: 360, atTop: false, atEnd: true };

test('a pull up at the end asks for what comes next, a pull down at the top goes back', () => {
  expect(pullOf(start, 184, 300)).toBe('past-end');
  expect(pullOf({ ...start, atEnd: false, atTop: true }, 184, 500)).toBe('past-top');
});

test('reading, short pulls, sideways moves and the edges of the screen ask for nothing', () => {
  expect(pullOf({ ...start, atEnd: false }, 180, 200)).toBeNull();
  expect(pullOf(start, 180, 320)).toBeNull();
  expect(pullOf(start, 280, 300)).toBeNull();
  expect(pullOf({ ...start, x: 10 }, 10, 200)).toBeNull();
  expect(pullOf(start, 180, 520)).toBeNull();
});

test('a page that has not been scrolled is at its top, and one a pixel short of its end is at its end', () => {
  expect(endsOf(0, 692, 5000)).toEqual({ atTop: true, atEnd: false });
  expect(endsOf(4307, 692, 5000)).toEqual({ atTop: false, atEnd: true });
});
