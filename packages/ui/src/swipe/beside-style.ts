import { BETWEEN, type Neighbour } from './neighbour';
import type { Way } from './ways';

interface BesideStyle {
  readonly position: 'absolute';
  readonly width: '100%';
  readonly height: '100%';
  readonly top?: number | '100%';
  readonly bottom?: '100%';
  readonly left?: number | '100%';
  readonly right?: '100%';
  readonly marginTop?: number;
  readonly marginBottom?: number;
  readonly marginLeft?: number;
  readonly marginRight?: number;
}

const whole = { position: 'absolute', width: '100%', height: '100%' } as const;

/** Where a neighbour lies inside what moves, so that one movement takes both along. In shares of the picture: nothing is measured. */
export function besideStyle(way: Way, { peek }: Neighbour): BesideStyle {
  const away = peek === undefined ? BETWEEN : -peek;
  switch (way) {
    case 'up':
      return { ...whole, left: 0, top: '100%', marginTop: away };
    case 'down':
      return { ...whole, left: 0, bottom: '100%', marginBottom: away };
    case 'left':
      return { ...whole, top: 0, left: '100%', marginLeft: away };
    case 'right':
      return { ...whole, top: 0, right: '100%', marginRight: away };
  }
}
