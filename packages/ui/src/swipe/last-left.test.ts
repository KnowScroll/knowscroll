import { comesFrom, leftBy } from './last-left';

const size = () => ({ width: 360, height: 692 });

test('the next picture comes from the side the last one left the room on', () => {
  const from = (way: 'up' | 'down' | 'left' | 'right') => comesFrom(leftBy(way, 'next-topic', 0, undefined), 100, size);
  expect(from('up')).toEqual({ x: 0, y: 692 });
  expect(from('down')).toEqual({ x: 0, y: -692 });
  expect(from('left')).toEqual({ x: 360, y: 0 });
  expect(from('right')).toEqual({ x: -360, y: 0 });
});

test('it begins where the neighbour was, when there was one', () => {
  const left = leftBy('up', 'next-topic', 0, () => ({ x: 0, y: 120 }));
  expect(comesFrom(left, 100, size)).toEqual({ x: 0, y: 120 });
});

test('it has no side to come from when nothing left, or when that is long ago; after Back that is sooner', () => {
  expect(comesFrom(undefined, 0, size)).toBeUndefined();
  expect(comesFrom(leftBy('up', 'next-topic', 0, undefined), 3000, size)).toBeDefined();
  expect(comesFrom(leftBy('up', 'next-topic', 0, undefined), 3001, size)).toBeUndefined();
  expect(comesFrom(leftBy('down', 'back', 0, undefined), 600, size)).toBeDefined();
  expect(comesFrom(leftBy('down', 'back', 0, undefined), 601, size)).toBeUndefined();
});
