import { blob, cuts, dot, line, shape } from '../../pen/marks.js';
import type { Pen } from '../../pen/pen.js';
import type { Tones } from '../../pen/tones.js';

/** The hats of a trade or a rank, drawn round the middle of a head 7 high that faces right. */
export const SERVICE_HATS = {
  // Seen from the side the brim is cocked up to a point before and behind, with a low crown between: a dip, two horns.
  tricorn: (pen, { ink, cut, paper }) => {
    shape(
      pen,
      [
        [-7.8, -5.6],
        [-4.2, -4.8],
        [-2.8, -7.2],
        [1, -7.8],
        [3.4, -5.8],
        [8.8, -4.6],
        [4.6, -1.7],
        [0, -1.3],
        [-4.6, -1.9],
      ],
      ink,
      0.15,
    );
    line(
      pen,
      [
        [-7, -5],
        [-3.4, -3.1],
        [0.6, -3.6],
        [4, -3],
        [7.8, -4.3],
      ],
      paper,
      0.7,
    );
    dot(pen, 1.6, -5.2, 0.8, paper);
    cuts(pen, cut, [[-2.4, -6.4, 3.4, 0.3, -0.2]]);
  },
  shako: (pen, { ink, cut, paper }) => {
    blob(
      pen,
      [
        [-0.8, -10],
        [-2.2, -13.6],
        [0.6, -16],
        [2.4, -13],
        [1, -10],
      ],
      ink,
    );
    shape(
      pen,
      [
        [-3, -1.8],
        [-4, -10.4],
        [4, -10.8],
        [3.3, -2],
      ],
      ink,
      0,
    );
    shape(
      pen,
      [
        [2.8, -2.8],
        [6.4, -1.4],
        [3, -1.3],
      ],
      ink,
      0,
    );
    dot(pen, 1.2, -6.4, 1.1, paper);
    cuts(pen, cut, [
      [-3.6, -9.4, 7.2, 0.35, -0.03],
      [-3, -3.2, 6.2, 0.35],
      [-1.4, -11.4, 3.8, 0.3, -1.3],
    ]);
  },
  // A low cloth cap: straight sides, a flat round top that tips forward over the brow, a small stiff peak.
  kepi: (pen, { ink, cut, paper }) => {
    shape(
      pen,
      [
        [-3.9, -1.8],
        [-3.8, -4],
        [-3.1, -6.9],
        [5, -5.1],
        [4.2, -3.7],
        [3.9, -2.3],
      ],
      ink,
      0,
    );
    shape(
      pen,
      [
        [3.5, -2.9],
        [6.8, -1.2],
        [6.4, -0.6],
        [3.3, -1.5],
      ],
      ink,
      0,
    );
    // The edge of the top and the band are all that model so small a cap.
    cuts(pen, paper, [[-2.7, -6.15, 7.2, 0.45, 0.22]]);
    cuts(pen, cut, [[-3.4, -3.2, 7, 0.4, -0.06]]);
  },
  bicorne: (pen, { ink, cut, paper }) => {
    blob(
      pen,
      [
        [-7, -0.6],
        [-5.4, -4.6],
        [-1, -8],
        [2.6, -7.4],
        [6.2, -3.6],
        [7.4, -1],
        [1, -2.6],
      ],
      ink,
    );
    dot(pen, 1, -4.6, 1, paper);
    cuts(pen, cut, [
      [-6, -1.8, 5.4, 0.35, -0.55],
      [1.4, -6.6, 5.6, 0.35, 0.7],
    ]);
  },
  crest: (pen, { ink, cut }) => {
    blob(
      pen,
      [
        [-6.4, -2.4],
        [-5.4, -7.4],
        [-0.6, -9.8],
        [4, -8.2],
        [5.4, -5],
        [2, -4.4],
        [-2.4, -4.2],
      ],
      ink,
    );
    cuts(
      pen,
      cut,
      [-2.6, -2.15, -1.7, -1.25, -0.8].map(
        (angle) => [-0.2 + Math.cos(angle) * 4.6, -3.2 + Math.sin(angle) * 4.6, 2.4, 0.3, angle] as const,
      ),
    );
    shape(
      pen,
      [
        [-4.4, 2.8],
        [-4, -3],
        [-1, -4.8],
        [2.6, -4.2],
        [4.2, -1.6],
        [1.6, -1.4],
        [1, 2.6],
        [-1, 1],
      ],
      ink,
      0,
    );
    cuts(pen, cut, [
      [-3.4, -1.8, 7.4, 0.4, -0.06],
      [0.3, -0.8, 3, 0.3, 1.45],
    ]);
  },
  souwester: (pen, { ink, cut }) => {
    blob(
      pen,
      [
        [-7.8, 3],
        [-4.8, -0.8],
        [-3.4, -4.6],
        [0.6, -5.6],
        [3.6, -4],
        [6, -1.6],
        [1.4, -2.2],
        [-2, -1],
        [-4, 2],
      ],
      ink,
    );
    cuts(pen, cut, [
      [-3, -2.6, 7.6, 0.4, 0.02],
      [-2.4, -4.2, 3.4, 0.3, -0.35],
      [-6.2, 1.6, 3.4, 0.3, -0.85],
    ]);
  },
  crown: (pen, { ink, paper }) => {
    shape(
      pen,
      [
        [-3.6, -2],
        [-4.6, -8.6],
        [-2.3, -5.6],
        [0, -9.4],
        [2.3, -5.7],
        [4.6, -8.8],
        [3.7, -2.4],
      ],
      ink,
      0,
    );
    for (const [x, y] of [
      [-4.6, -8.8],
      [0, -9.6],
      [4.6, -9],
    ] as const)
      dot(pen, x, y, 0.85, ink);
    cuts(pen, paper, [
      [-3.3, -3.4, 6.8, 0.45, -0.05],
      [-0.6, -5.8, 1.4, 0.55],
    ]);
  },
  diadem: (pen, { ink, paper }) => {
    shape(
      pen,
      [
        [-2.6, -3],
        [-2.8, -6],
        [-1.2, -4.8],
        [0.6, -7.6],
        [2.2, -5],
        [3.8, -6],
        [3.2, -2.6],
      ],
      ink,
      0,
    );
    dot(pen, 0.6, -7.8, 0.8, ink);
    cuts(pen, paper, [[-2.2, -3.6, 5.2, 0.35, 0.02]]);
    dot(pen, 0.6, -5.2, 0.5, paper);
  },
  sailor: (pen, { ink, cut }) => {
    line(
      pen,
      [
        [-3.6, -2.2],
        [-6.4, 0.2],
        [-7.4, 4],
      ],
      ink,
      1.1,
    );
    line(
      pen,
      [
        [-3.6, -2.4],
        [-5, 1.6],
        [-5.2, 4.4],
      ],
      ink,
      0.9,
    );
    blob(
      pen,
      [
        [-3.8, -2.2],
        [-4.8, -4.8],
        [-1, -6],
        [3.4, -5.6],
        [4.8, -4],
        [3.6, -2.4],
      ],
      ink,
    );
    cuts(pen, cut, [
      [-3.4, -3.2, 7, 0.5, -0.03],
      [-3.4, -4.9, 6, 0.25, -0.06],
    ]);
  },
} as const satisfies Record<string, (pen: Pen, tones: Tones) => void>;
