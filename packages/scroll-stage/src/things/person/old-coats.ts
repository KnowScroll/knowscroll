import { blob, cuts, line, shape, type Spot } from '../../pen/marks.js';
import { mix } from '../../pen/numbers.js';
import type { Pen } from '../../pen/pen.js';
import type { Tones } from '../../pen/tones.js';

/** The clothes of antiquity and the Middle Ages, above the waist. */
export const OLD_COATS = {
  tunic: (pen, { cut, paper }) => {
    line(
      pen,
      [
        [-1.6, -12.8],
        [1, -10.8],
        [3, -11.8],
      ],
      paper,
      0.7,
    );
    line(
      pen,
      [
        [-3, -1.4],
        [3.4, -1.8],
      ],
      paper,
      1.1,
    );
    cuts(pen, cut, [
      [-1, -8.6, 6, 0.4, 1.5],
      [1.4, -8, 5, 0.3, 1.7],
    ]);
  },
  toga: (pen, { ink, mid }) => {
    // The long cloth goes over the far shoulder and round under the near arm, in deep folds, with its dark stripe.
    line(
      pen,
      [
        [-2.6, -12.8],
        [1.4, -7],
        [3.8, -1.8],
      ],
      ink,
      2,
    );
    line(
      pen,
      [
        [-4, -10.2],
        [-1.4, -4.6],
        [2.2, -0.2],
      ],
      ink,
      0.7,
    );
    cuts(pen, mid, [
      [-3.4, -8, 8, 0.5, 1],
      [-1, -11.6, 8, 0.4, 0.95],
      [-3.6, -3, 5, 0.4, 0.55],
    ]);
  },
  surcoat: (pen, { ink, mid }) => {
    // A cross on the pale cloth, and a sword belt.
    const cross: readonly Spot[] = [
      [0.4, -11],
      [2.2, -11],
      [2.2, -9],
      [4, -9],
      [4, -7.2],
      [2.2, -7.2],
      [2.2, -3.2],
      [0.4, -3.2],
      [0.4, -7.2],
      [-1.4, -7.2],
      [-1.4, -9],
      [0.4, -9],
    ];
    shape(pen, cross, ink, 0);
    line(
      pen,
      [
        [-3.4, -1],
        [3.6, -1.8],
      ],
      ink,
      1.3,
    );
    cuts(pen, mid, [[-2.8, -9, 6, 0.35, 1.65]]);
  },
  gambeson: (pen, { cut }) => {
    // Quilted: stitched in upright rows, under a belt.
    for (const x of [-2.6, -0.6, 1.4, 3])
      line(
        pen,
        [
          [x - 0.4, -10.6 + Math.abs(x) * 0.3],
          [x, -2.4],
        ],
        cut,
        0.4,
        [1.2, 0.7],
      );
    line(
      pen,
      [
        [-3.2, -1.2],
        [3.4, -1.6],
      ],
      cut,
      1,
    );
  },
} satisfies Readonly<Record<string, (pen: Pen, tones: Tones) => void>>;

/** The rings of a mail sleeve or stocking, along a limb. */
export function mail(pen: Pen, from: Spot, to: Spot, tones: Tones): void {
  line(pen, [from, to], tones.mid, 1.2, [0.4, 1.1]);
}

/** The end of a toga thrown over the forearm: it hangs from there in a long point, edged with its dark stripe. */
export function drape(pen: Pen, elbow: Spot, hand: Spot, tones: Tones): void {
  const [x, y] = [mix(elbow[0], hand[0], 0.45), mix(elbow[1], hand[1], 0.45)];
  const spots: readonly Spot[] = [
    [elbow[0] - 1.8, elbow[1] - 1.2],
    [x + 1.4, y - 1.4],
    [x + 2.2, Math.min(-0.8, y + 4)],
    // It hangs no lower than the ground, under a man who lies down.
    [x - 0.4, Math.min(-0.5, y + 13)],
    [elbow[0] - 3.2, Math.min(-1, elbow[1] + 6)],
  ];
  blob(pen, spots, tones.paper);
  line(pen, [...spots, spots[0]!], tones.ink, 0.7);
  line(pen, [spots[1]!, [x + 0.6, Math.min(-0.8, y + 4)], spots[3]!], tones.ink, 0.9);
  cuts(pen, tones.mid, [[elbow[0] - 0.6, elbow[1] + 1, 7, 0.35, 1.5]]);
}
