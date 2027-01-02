/** Caps, hoods and helmets of a certain time, drawn round the middle of a head 7 high that faces right. */
import { blob, cuts, dot, line, type Spot } from '../../pen/marks.js';
import type { Pen } from '../../pen/pen.js';
import type { Tones } from '../../pen/tones.js';

/** Linen is pale with a black edge, so that it has a shape before a pale sky. */
function linen(pen: Pen, spots: readonly Spot[], { ink, paper }: Tones): void {
  blob(pen, spots, paper);
  line(pen, [...spots, spots[0]!], ink, 0.7);
}

export const PERIOD_HATS = {
  // A deep brim that stands round the face and frames it in pale, a low crown behind, ribbons tied under the chin.
  bonnet: (pen, { ink, cut, paper }) => {
    blob(
      pen,
      [
        [-5.4, -1.2],
        [-5, -4.6],
        [-1.8, -6.2],
        [2.6, -7.8],
        [7, -6.2],
        [4.8, -3.4],
        [1.6, -1.6],
        [0.4, 1.6],
        [-3, 1.6],
      ],
      ink,
    );
    line(
      pen,
      [
        [6.4, -5.8],
        [3.6, -3],
        [1.2, -0.6],
        [0.8, 1.8],
        [2.6, 3.8],
      ],
      paper,
      0.8,
    );
    line(
      pen,
      [
        [1, 2.4],
        [0.6, 5.4],
      ],
      paper,
      0.6,
    );
    cuts(pen, cut, [
      [-4, -3.2, 5.4, 0.35, -0.5],
      [-0.4, -5.6, 5, 0.35, -0.3],
    ]);
  },
  // A full round cap with a frill round the face and a ribbon drawn through it.
  mobcap: (pen, tones) => {
    linen(
      pen,
      [
        [3.6, -2.6],
        [2.8, -5.4],
        [0, -8],
        [-4, -8.2],
        [-6.4, -5.2],
        [-5.8, -1],
        [-6.6, 2],
        [-4, 0.6],
        [-2.6, -2],
        [0.4, -2.6],
        [3, -1.2],
      ],
      tones,
    );
    line(
      pen,
      [
        [-5.4, -2],
        [-2.8, -3.8],
        [0, -4.4],
        [3, -3.4],
      ],
      tones.ink,
      1,
    );
    for (const [x, y] of [
      [3.4, -1.6],
      [-6, 1.4],
      [-4.6, 0.6],
    ] as const)
      dot(pen, x, y, 0.8, tones.paper);
    cuts(pen, tones.mid, [[-3.4, -7, 3.4, 0.3, 2.4]]);
  },
  // A hood that frames the face, its long point hanging down behind.
  hood: (pen, { ink, cut }) => {
    blob(
      pen,
      [
        [3.8, -2.8],
        [2, -5.8],
        [-2, -6.2],
        [-5.4, -4.6],
        [-8.4, -2],
        [-9.8, 3],
        [-9.6, 8.6],
        [-7.6, 4],
        [-5.6, 1.2],
        [-4.8, 4],
        [-1.6, 6.2],
        [2.6, 4.2],
        [1.2, 3],
        [-0.4, 0.8],
        [0, -1.4],
        [1.4, -2.6],
      ],
      ink,
    );
    line(
      pen,
      [
        [3.4, -2.8],
        [0.4, -2],
        [-1.2, 0.4],
        [0, 2.8],
        [2, 4],
      ],
      cut,
      0.55,
    );
    cuts(pen, cut, [
      [-5, -3.6, 4.6, 0.35, -0.2],
      [-7.8, -0.6, 6, 0.3, 1.75],
    ]);
  },
  // A square of linen over the head, down over the shoulders.
  headcloth: (pen, tones) => {
    linen(
      pen,
      [
        [3.8, -2.6],
        [2.4, -5.2],
        [-1.4, -5.8],
        [-4.6, -4.2],
        [-5.8, 0],
        [-7.6, 7.4],
        [-5, 9],
        [-1.2, 7.4],
        [-1.4, 2.4],
        [-0.8, -1.6],
        [1.4, -2.6],
      ],
      tones,
    );
    cuts(pen, tones.mid, [
      [-4, -1.6, 9, 0.35, 1.9],
      [-2.4, -4.2, 3.6, 0.3, 2.5],
    ]);
  },
  // The round steel helmet of the world wars: a deep bowl, a narrow brim that dips at the neck, a strap to the chin.
  steel: (pen, { ink, mid, paper }) => {
    blob(
      pen,
      [
        [-4.4, -0.6],
        [-3.8, -4.8],
        [-0.4, -7],
        [3.2, -5.8],
        [4.6, -2.8],
        [6.2, -1.4],
        [1.6, -1.8],
        [-2.6, -1.2],
        [-5.8, 1],
      ],
      ink,
    );
    line(
      pen,
      [
        [-5.2, 0],
        [-2.6, -1.6],
        [1.6, -2.4],
        [5.6, -1.8],
      ],
      mid,
      0.6,
    );
    line(
      pen,
      [
        [-0.6, -1.6],
        [1.4, 2.8],
      ],
      mid,
      0.55,
    );
    cuts(pen, paper, [[-2.2, -5.2, 3.6, 0.45, -0.5]]);
  },
  // The deeper helmet of today under a mottled cover, with the mount for a night glass over the brow.
  combat: (pen, { ink, mid, paper }) => {
    blob(
      pen,
      [
        [-4.8, 0.6],
        [-4.8, -3.8],
        [-1.6, -6.6],
        [2.4, -6.4],
        [4.6, -4],
        [4.4, -1.8],
        [0.6, -2],
        [-0.8, 0.8],
      ],
      ink,
    );
    line(
      pen,
      [
        [3.6, -5],
        [6, -4.6],
        [5.8, -2.6],
      ],
      ink,
      1.4,
    );
    // The band that holds the cover on.
    line(
      pen,
      [
        [-4.6, -2.4],
        [4.4, -3.4],
      ],
      mid,
      0.8,
    );
    line(
      pen,
      [
        [-0.6, 0],
        [1.8, 3.2],
      ],
      mid,
      0.7,
    );
    cuts(pen, paper, [[-3.6, -4, 2.6, 0.3, -0.7]]);
  },
} as const satisfies Record<string, (pen: Pen, tones: Tones) => void>;
