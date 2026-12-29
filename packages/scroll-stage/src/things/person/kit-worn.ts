/** What a soldier has strapped on over his coat. */
import { box, cuts, dot, line } from '../../pen/marks.js';
import type { Pen } from '../../pen/pen.js';
import type { Tones } from '../../pen/tones.js';

/** Two white belts that cross on the chest, with a cartridge box behind the hip: a soldier of the line, about 1700 to 1800. */
export function crossbelts(pen: Pen, { ink, paper }: Tones): void {
  line(
    pen,
    [
      [-2.6, -12],
      [3.6, -0.8],
    ],
    paper,
    1.2,
  );
  line(
    pen,
    [
      [2.8, -11.2],
      [-3.4, -1.4],
    ],
    paper,
    1.2,
  );
  box(pen, -6.8, -1.6, 4, 4, ink, 0.15);
  dot(pen, -4.8, 0.4, 0.7, paper);
}

/** A belt with square pouches, a strap over the shoulder and a square pack with a roll on it. */
export function webbing(pen: Pen, { ink, cut, mid, paper }: Tones): void {
  box(pen, -9, -11.4, 6, 9, ink, 0.2);
  box(pen, -9.6, -13.6, 7.2, 2.6, mid, 0.2);
  cuts(pen, cut, [
    [-8.4, -7.6, 4.6, 0.4, 0.04],
    [-8.4, -4.4, 4.6, 0.3, 0.04],
  ]);
  line(
    pen,
    [
      [-3, -11.6],
      [1.4, -9.6],
      [2.8, -1.6],
    ],
    mid,
    1.1,
  );
  line(
    pen,
    [
      [-3.6, -0.6],
      [4, -1.2],
    ],
    mid,
    1.2,
  );
  for (const x of [0, 2.9]) {
    box(pen, x, -2.6, 2.4, 3.4, ink, 0.1);
    line(
      pen,
      [
        [x, -2.6],
        [x + 2.4, -2.6],
      ],
      paper,
      0.45,
    );
  }
}
