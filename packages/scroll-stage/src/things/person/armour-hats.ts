import { blob, cuts, dot, line, shape, type Spot } from '../../pen/marks.js';
import type { Pen } from '../../pen/pen.js';
import type { Tones } from '../../pen/tones.js';

/** Iron is grey with a black edge and one bright glint: that is what tells a helmet from a felt hat. */
function iron(pen: Pen, spots: readonly Spot[], { ink, mid }: Tones): void {
  blob(pen, spots, mid);
  line(pen, [...spots, spots[0]!], ink, 0.75);
}

/** The helmets and the veil of older times, drawn round the middle of a head 7 high that faces right. */
export const ARMOUR_HATS = {
  kettle: (pen, tones) => {
    iron(
      pen,
      [
        [-4, -2.4],
        [-3.4, -5.6],
        [0, -7.2],
        [3.4, -5.6],
        [4.2, -2.6],
      ],
      tones,
    );
    shape(
      pen,
      [
        [-7.6, -0.4],
        [-4, -3],
        [4.4, -3.2],
        [8, -0.8],
        [4, -1.6],
        [-3.6, -1.4],
      ],
      tones.ink,
      0,
    );
    cuts(pen, tones.paper, [
      [-6.4, -1.4, 5, 0.3, -0.55],
      [-1.6, -6.4, 4, 0.4, 0.45],
    ]);
  },
  galea: (pen, tones) => {
    // A neck guard that sticks out behind, and a cheek piece before the ear.
    iron(
      pen,
      [
        [-6.2, 1.6],
        [-3.8, -0.6],
        [-3.8, -4.2],
        [0, -5.8],
        [3.6, -4.4],
        [4.6, -2],
        [0.6, -2.2],
        [-3.2, 1.2],
      ],
      tones,
    );
    iron(
      pen,
      [
        [-0.2, -2],
        [2, -2],
        [1.8, 2.4],
        [0.2, 3],
      ],
      tones,
    );
    dot(pen, 0, -6.6, 1.1, tones.ink);
    cuts(pen, tones.paper, [[-2.6, -3.6, 5.4, 0.45, -0.25]]);
  },
  helm: (pen, tones) => {
    blob(
      pen,
      [
        [-1, -6.4],
        [-3.6, -10.6],
        [-7.8, -10.4],
        [-9.8, -6.8],
        [-7, -7.8],
        [-4.6, -6.6],
      ],
      tones.ink,
    );
    // The whole head is shut in: a round skull, and a visor drawn out to a point with a slit to see through.
    iron(
      pen,
      [
        [-4.2, 3.4],
        [-4.4, -2.6],
        [-1.8, -6.2],
        [2, -6.4],
        [4.2, -3.6],
        [4.4, -1.6],
        [7.4, 1],
        [3.6, 2.8],
        [3.2, 4],
      ],
      tones,
    );
    line(
      pen,
      [
        [0.4, -1.2],
        [5, -0.8],
      ],
      tones.ink,
      1,
    );
    for (const [x, y] of [
      [4.4, 1.2],
      [3, 1.8],
      [5.8, 0.9],
    ] as const)
      dot(pen, x, y, 0.35, tones.ink);
    dot(pen, -0.6, -0.2, 0.8, tones.ink);
    cuts(pen, tones.paper, [[-3, -2.4, 4.6, 0.55, -0.9]]);
  },
  veil: (pen, { ink, paper, mid }) => {
    const cloth: readonly Spot[] = [
      [3.4, -2.6],
      [1.2, -5.2],
      [-2.6, -5],
      [-4.8, -2],
      [-5.6, 3],
      [-7.6, 9],
      [-4.4, 8.4],
      [-2.4, 4.4],
      [-1.8, 0],
      [0.8, -2.6],
    ];
    blob(pen, cloth, paper);
    line(pen, [...cloth, cloth[0]!], ink, 0.7);
    cuts(pen, mid, [
      [-4.2, -0.6, 7.4, 0.35, 1.85],
      [-2, -4, 3.6, 0.3, 2.5],
    ]);
  },
  // The peaked cap of today: pale, rounded, its peak long and level.
  ballcap: (pen, { ink, paper, mid }) => {
    const crown: readonly Spot[] = [
      [-3.8, -1.2],
      [-3.4, -4.4],
      [-0.4, -5.6],
      [2.8, -4.2],
      [3.4, -2.2],
    ];
    blob(pen, crown, paper);
    line(pen, [...crown, crown[0]!], ink, 0.6);
    line(
      pen,
      [
        [2.8, -2.2],
        [7.8, -1.8],
      ],
      ink,
      1.3,
    );
    cuts(pen, mid, [[-1.2, -5.2, 3.6, 0.3, 1.8]]);
  },
} as const satisfies Record<string, (pen: Pen, tones: Tones) => void>;
