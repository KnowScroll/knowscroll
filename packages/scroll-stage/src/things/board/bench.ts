import { box, cuts, dot, line, shape } from '../../pen/marks.js';
import type { Pen } from '../../pen/pen.js';
import type { Tones } from '../../pen/tones.js';

/** How high the top of the table stands. */
export const TOP = 18;

/** The backs of the chairs, in grey so that black coats stand out before them. The chair's own stands higher than any head. */
export function chairBacks(pen: Pen, places: readonly number[], chair: number, { ink, mid }: Tones): void {
  places.forEach((x, seat) => {
    const high = seat === chair ? 49 : 30;
    const half = seat === chair ? 9.5 : 8;
    const spots = [
      [x - half, -TOP],
      [x - half, -high + 3],
      [x - half * 0.5, -high],
      [x, -high - (seat === chair ? 3 : 0)],
      [x + half * 0.5, -high],
      [x + half, -high + 3],
      [x + half, -TOP],
    ] as const;
    shape(pen, spots, mid, 0.2);
    line(pen, spots, ink, 1.1);
  });
}

/** A long table with a panelled front down to the floor, as a court or a council has. */
export function table(pen: Pen, { ink, cut, mid }: Tones): void {
  box(pen, -73, -TOP + 1.6, 146, TOP - 1.6, ink, 0.3);
  box(pen, -76, -TOP, 152, 3, ink, 0.2);
  line(
    pen,
    [
      [-74, -TOP + 3.6],
      [74, -TOP + 3.6],
    ],
    cut,
    0.7,
  );
  for (let panel = 0; panel < 5; panel += 1) {
    const x = -68 + panel * 28;
    line(
      pen,
      [
        [x, -11.6],
        [x + 24, -11.6],
        [x + 24, -2.6],
        [x, -2.6],
        [x, -11.6],
      ],
      mid,
      0.8,
    );
    cuts(pen, cut, [
      [x + 3, -9.8, 16, 0.45],
      [x + 6, -4.6, 13, 0.35],
    ]);
  }
}

/** A sheet before a place, seen nearly edge on, and for those who sit in wigs or beards a pot of ink beside it. */
export function papers(pen: Pen, x: number, facing: number, inked: boolean, { ink, paper }: Tones): void {
  const at = x + facing * 9;
  shape(
    pen,
    [
      [at - 4.6, -TOP + 0.6],
      [at - 3.2, -TOP - 2.2],
      [at + 5.4, -TOP - 2.2],
      [at + 4, -TOP + 0.6],
    ],
    paper,
    0,
  );
  line(
    pen,
    [
      [at - 2, -TOP - 0.8],
      [at + 3, -TOP - 0.8],
    ],
    ink,
    0.45,
  );
  if (inked) {
    box(pen, at + facing * 7 - 1.4, -TOP - 3, 2.8, 3, ink, 0);
    dot(pen, at + facing * 7, -TOP - 3, 1, ink);
  }
}
