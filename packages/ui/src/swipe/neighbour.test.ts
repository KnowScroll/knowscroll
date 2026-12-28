import { besideStyle } from './beside-style';
import { besideTo } from './neighbour';
import type { Way } from './ways';

const size = { width: 360, height: 692 };

test.each<[Way, { x: number; y: number }]>([
  ['up', { x: 0, y: -700 }],
  ['down', { x: 0, y: 700 }],
  ['left', { x: -368, y: 0 }],
  ['right', { x: 368, y: 0 }],
])('a neighbour that comes in with a swipe %s lies a thin line away', (way, to) => {
  expect(besideTo(way, size, { key: 'two' })).toEqual(to);
});

test('one that peeks lies that far inside the picture already, and is drawn there', () => {
  expect(besideTo('up', size, { key: 'two', peek: 92 })).toEqual({ x: 0, y: -600 });
  expect(besideStyle('up', { key: 'two', peek: 92 })).toMatchObject({ top: '100%', marginTop: -92 });
});
