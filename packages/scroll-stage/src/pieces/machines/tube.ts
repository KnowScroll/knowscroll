import { line, shape, type Spot } from '../../pen/marks.js';
import type { DrawPiece } from '../look.js';
import { edged } from '../rim.js';
import { hatch } from './metal.js';

/** How thick a wall is. A piston is drawn to fit between two of them. */
export const WALL = 7;

/** A tube, a cylinder or a tank cut open: two walls and a floor, and a lid that slides across when it is closed. */
export const drawTube: DrawPiece = (pen, { width, height, thread, seed, is }) => {
  const wall = Math.min(WALL, width / 3, height / 3);
  const [half, high] = [width / 2, height / 2];
  const inside = width - wall * 2;
  // A thin wash, and the round of the tube shown by the light along both walls.
  shape(
    pen,
    [
      [-half + wall, -high],
      [half - wall, -high],
      [half - wall, high - wall],
      [-half + wall, high - wall],
    ],
    'rgba(242,232,208,.2)',
    0,
  );
  if (inside > 16) {
    for (const [x, colour] of [
      [-half + wall + 3.5, 'rgba(255,252,240,.6)'],
      [half - wall - 3.5, 'rgba(20,18,13,.2)'],
    ] as const)
      line(
        pen,
        [
          [x, -high + 6],
          [x, high - wall - 4],
        ],
        colour,
        2.4,
      );
  }
  const cup: readonly Spot[] = [
    [-half, -high],
    [-half + wall, -high],
    [-half + wall, high - wall],
    [half - wall, high - wall],
    [half - wall, -high],
    [half, -high],
    [half, high],
    [-half, high],
  ];
  edged(pen, cup, thread, seed);
  for (const x of [-half, half - wall]) hatch(pen, x, -high, wall, height - wall, thread);
  hatch(pen, -half, high - wall, width, wall, thread);

  const closed = is('closed');
  if (closed <= 0.01) return;
  const reach = width * closed;
  edged(
    pen,
    [
      [-half, -high],
      [-half + reach, -high],
      [-half + reach, -high + wall],
      [-half, -high + wall],
    ],
    thread,
    seed + 1,
  );
  hatch(pen, -half, -high, reach, wall, thread);
};
