import { blob, dot, limb, shape, type Spot } from '../../pen/marks.js';
import type { Pen } from '../../pen/pen.js';

export type Hat = 'cap' | 'brim' | 'bare' | 'helmet';

/** A head in profile with a nose and a hat, looking to `facing`: 1 right, -1 left. */
export function crewHead(pen: Pen, [x, y]: Spot, size: number, facing: 1 | -1, hat: Hat, colour: string): void {
  dot(pen, x, y, size, colour);
  shape(
    pen,
    [
      [x + facing * size * 0.7, y - size * 0.4],
      [x + facing * size * 1.55, y + size * 0.15],
      [x + facing * size * 0.7, y + size * 0.55],
    ],
    colour,
    0,
  );
  if (hat === 'bare') return;
  if (hat === 'helmet') {
    blob(
      pen,
      [
        [x - size * 1.1, y],
        [x - size * 0.8, y - size * 1.2],
        [x + size * 0.2, y - size * 1.5],
        [x + size * 1.1, y - size * 0.7],
        [x + size * 0.9, y - size * 0.2],
      ],
      colour,
    );
    return;
  }
  const peak = hat === 'brim' ? size * 2 : size * 1.7;
  shape(
    pen,
    [
      [x - (hat === 'brim' ? size * 1.8 : size), y - size * 0.45],
      [x - size * 0.8, y - size * 1.25],
      [x + size * 0.5, y - size * 1.35],
      [x + facing * peak, y - size * 0.5],
    ],
    colour,
    0,
  );
}

export interface Stander {
  readonly x: number;
  /** The deck under the feet. */
  readonly y: number;
  readonly height: number;
  readonly facing: 1 | -1;
  readonly hat: Hat;
}

/** A hand on a boat, standing with a slight lean into the work; answers with where the hands are. */
export function crewStanding(pen: Pen, { x, y, height, facing, hat }: Stander, colour: string): Spot {
  const hip: Spot = [x, y - height * 0.45];
  const neck: Spot = [x + facing * height * 0.09, y - height * 0.77];
  const hands: Spot = [x + facing * height * 0.3, y - height * 0.55];
  limb(pen, hip, [x - facing * height * 0.14, y], height * 0.15, height * 0.09, colour);
  limb(pen, hip, [x + facing * height * 0.13, y], height * 0.15, height * 0.09, colour);
  limb(pen, hip, neck, height * 0.2, height * 0.25, colour);
  limb(pen, neck, hands, height * 0.11, height * 0.07, colour);
  crewHead(pen, [neck[0] + facing * height * 0.03, y - height * 0.89], height * 0.1, facing, hat, colour);
  return hands;
}
