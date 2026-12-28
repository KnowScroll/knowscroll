import { blob, cuts, dot, line, ring, shape } from '../../pen/marks.js';
import { clamp, ramp } from '../../pen/numbers.js';
import type { Pen } from '../../pen/pen.js';
import { CREAM, INK, type Tones } from '../../pen/tones.js';
import { cord, faded, lettered, turned } from '../kit.js';
import type { DrawThing } from '../look.js';

/** One cask standing on its end, 42 wide and 56 high, its middle at 0,0. */
function cask(pen: Pen, tones: Tones, sign: string): void {
  const { ink, cut } = tones;
  blob(
    pen,
    [
      [-16, -28],
      [0, -29],
      [16, -28],
      [20, -15],
      [21.6, 0],
      [20, 15],
      [16, 28],
      [0, 29],
      [-16, 28],
      [-20, 15],
      [-21.6, 0],
      [-20, -15],
    ],
    ink,
  );
  // The joints between the staves follow the swell of the belly.
  for (const across of [-0.66, -0.32, 0.02, 0.36, 0.68])
    cord(
      pen,
      [
        [across * 16, -26],
        [across * 21, -13],
        [across * 22.4, 0],
        [across * 21, 13],
        [across * 16, 26],
      ],
      cut,
      0.6,
    );
  for (const [y, half] of [
    [-23, 18.4],
    [-12, 21],
    [12, 21],
    [23, 18.4],
  ] as const) {
    cord(
      pen,
      [
        [-half, y - 1],
        [-half * 0.5, y + 1],
        [half * 0.5, y + 1],
        [half, y - 1],
      ],
      ink,
      4.4,
    );
    cord(
      pen,
      [
        [-half + 1.4, y - 2.2],
        [-half * 0.5, y - 0.8],
        [half * 0.4, y - 0.8],
      ],
      cut,
      0.8,
    );
    for (const x of [-half * 0.7, half * 0.7]) dot(pen, x, y, 0.8, cut);
  }
  cuts(pen, cut, [
    [-17.6, -6, 13, 0.9, 1.6],
    [-14, -25.6, 26, 0.5, -0.04],
  ]);
  if (sign === '') return;
  blob(
    pen,
    [
      [-13, -7],
      [0, -8.4],
      [13, -7],
      [13.6, 5],
      [0, 6.6],
      [-13.6, 5],
    ],
    CREAM,
  );
  lettered(pen, sign, { x: 0, y: 2.6, width: 23, most: 9 }, INK);
}

/** The same cask on its side, seen at its end: the head with its boards, the hoop round it and the bung. */
function head(pen: Pen, tones: Tones, sign: string): void {
  const { ink, cut } = tones;
  dot(pen, 0, 0, 23, ink);
  ring(pen, 0, 0, 20.4, 0.9, cut);
  ring(pen, 0, 0, 16.6, 0.8, cut);
  for (const x of [-9, 0, 9])
    line(
      pen,
      [
        [x, -Math.sqrt(16.6 ** 2 - x ** 2)],
        [x, Math.sqrt(16.6 ** 2 - x ** 2)],
      ],
      cut,
      0.55,
    );
  for (let nail = 0; nail < 10; nail += 1)
    dot(pen, Math.cos(nail * 0.63) * 18.5, Math.sin(nail * 0.63) * 18.5, 0.75, cut);
  pen.beginPath();
  pen.arc(0, 0, 21.8, -2.6, -1.4);
  pen.stroke(cut, 1.2);
  if (sign !== '') {
    shape(
      pen,
      [
        [-14, -6],
        [14, -6],
        [14, 6],
        [-14, 6],
      ],
      CREAM,
      0.3,
    );
    lettered(pen, sign, { x: 0, y: 3.4, width: 25, most: 9 }, INK);
    return;
  }
  dot(pen, 0, 9, 3, cut);
  dot(pen, 0, 9, 1.8, INK);
}

interface Slot {
  readonly x: number;
  readonly tier: number;
}

/** Where casks stand by how many there are: a pair side by side, then a pyramid. */
function slots(count: number): { readonly size: number; readonly places: readonly Slot[] } {
  if (count <= 1) return { size: 1, places: [{ x: 0, tier: 0 }] };
  if (count <= 3)
    return {
      size: 0.53,
      places: [
        { x: -12, tier: 0 },
        { x: 12, tier: 0 },
        { x: 0, tier: 1 },
      ],
    };
  const size = 0.37;
  return {
    size,
    places: [
      { x: -16.4, tier: 0 },
      { x: 0, tier: 0 },
      { x: 16.4, tier: 0 },
      { x: -8.2, tier: 1 },
      { x: 8.2, tier: 1 },
      { x: 0, tier: 2 },
    ],
  };
}

/** One barrel or a stack of them, standing on their ends or laid on their sides. */
export const barrel: DrawThing = (pen, look) => {
  const { tones } = look;
  const count = clamp(look.count, 1, 6);
  const lying = ramp(0, 1, look.is('lying'));
  const { size, places } = slots(Math.ceil(count));
  places.slice(0, Math.ceil(count)).forEach(({ x, tier }, index) => {
    const newest = index === Math.ceil(count) - 1;
    const sign = index === 0 ? look.sign : '';
    // Standing they stack by their height; lying, end on, by their width, each in the hollow of two below.
    const y = -size * (29 + tier * 56) * (1 - lying) - size * (23 + tier * 39) * lying;
    faded(pen, newest ? count - Math.ceil(count) + 1 : 1, () =>
      turned(pen, x * (1 + lying * 0.06), y, 0, () => {
        pen.scale(size);
        faded(pen, 1 - ramp(0.35, 0.65, lying), () =>
          turned(pen, 0, 0, ramp(0, 0.6, lying) * 1.4, () => cask(pen, tones, sign)),
        );
        faded(pen, ramp(0.35, 0.65, lying), () => head(pen, tones, sign));
      }),
    );
  });
  if (lying > 0.5)
    faded(pen, lying, () => {
      for (const side of [-1, 1])
        shape(
          pen,
          [
            [side * 25 * (count > 1 ? 1 : 0.7), 0],
            [side * 13 * (count > 1 ? 1.6 : 1), 0],
            [side * 14 * (count > 1 ? 1.6 : 1), -6 * size],
          ],
          INK,
          0.2,
        );
    });
};
