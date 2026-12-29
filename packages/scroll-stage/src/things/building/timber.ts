import { box, cuts, dot, line, shape } from '../../pen/marks.js';
import type { Pen } from '../../pen/pen.js';
import type { Tones } from '../../pen/tones.js';
import type { Pane } from './lamps.js';

export const TIMBER_PANES: readonly Pane[] = [
  { x: -5, y: -62, width: 10, height: 10, head: 'round' },
  { x: -18, y: -44, width: 11, height: 13 },
  { x: 7, y: -44, width: 11, height: 13 },
  { x: -20, y: -19, width: 13, height: 12 },
];

/** Boards laid level, each over the one below: what says at once that a house is of wood. */
function boards(pen: Pen, { cut }: Tones): void {
  for (let y = -46; y < -2; y += 4)
    line(
      pen,
      [
        [-25, y],
        [25, y],
      ],
      cut,
      0.55,
    );
  for (let y = -68; y < -49; y += 4) {
    const half = (y + 72) * 1.02 - 1.6;
    if (half > 2)
      line(
        pen,
        [
          [-half, y],
          [half, y],
        ],
        cut,
        0.55,
      );
  }
}

/** The porch across the front: its own little roof, turned posts and a rail. */
function porch(pen: Pen, { ink, cut, paper }: Tones): void {
  shape(
    pen,
    [
      [-34, -22.4],
      [-29, -28],
      [29, -28],
      [34, -22.4],
    ],
    ink,
    0.25,
  );
  line(
    pen,
    [
      [-34, -22.6],
      [34, -22.6],
    ],
    paper,
    1.3,
  );
  for (const x of [-30, -2, 30]) {
    box(pen, x - 2, -22.6, 4, 23, ink, 0.1);
    line(
      pen,
      [
        [x, -21],
        [x, -2],
      ],
      paper,
      1.1,
    );
    // A bracket under the roof on each side of the post.
    for (const side of [-1, 1])
      line(
        pen,
        [
          [x + side * 1.6, -17],
          [x + side * 5, -21.6],
        ],
        paper,
        0.9,
      );
  }
  line(
    pen,
    [
      [-29, -8.6],
      [-3, -8.6],
    ],
    paper,
    1.1,
  );
  for (let x = -26; x < -3; x += 3.6)
    line(
      pen,
      [
        [x, -8],
        [x, -2],
      ],
      cut,
      0.8,
    );
  box(pen, -34, -2, 68, 3, ink, 0.2);
  cuts(pen, cut, [[-33, -1, 66, 0.6]]);
}

/** A wooden town house of about 1900: its gable to the street, level boards and a porch. */
export function timberHouse(pen: Pen, tones: Tones): void {
  const { ink, cut, paper } = tones;
  box(pen, 13, -74, 7, 20, ink, 0.3);
  cuts(pen, cut, [[12, -72.6, 9, 0.6]]);
  shape(
    pen,
    [
      [-26, 1],
      [-26, -49],
      [0, -72],
      [26, -49],
      [26, 1],
    ],
    ink,
    0.3,
  );
  boards(pen, tones);
  // The roof runs out over the walls, with pale boards along the gable.
  line(
    pen,
    [
      [-32, -45],
      [0, -73],
      [32, -45],
    ],
    ink,
    6,
  );
  line(
    pen,
    [
      [-31, -43.4],
      [0, -70],
      [31, -43.4],
    ],
    paper,
    1.3,
  );
  for (const { x, y, width, height } of TIMBER_PANES.slice(1)) {
    box(pen, x - 1.6, y - 2.4, width + 3.2, height + 4, paper, 0.1);
    box(pen, x - 0.7, y - 0.7, width + 1.4, height + 1.4, ink, 0);
  }
  // The door, panelled, with a light over it.
  box(pen, 5.6, -20.6, 14, 20.6, paper, 0.1);
  box(pen, 7, -19, 11.2, 19, ink, 0.1);
  box(pen, 8.6, -17.4, 8, 6, cut, 0.1);
  dot(pen, 16, -8, 0.8, paper);
  porch(pen, tones);
}
