import { blob, box, dot, line, shape, type Spot } from '../../pen/marks.js';
import { sweeps } from '../carve.js';
import { linen, type DrawCollar } from './cloth.js';

/** Collars of the looks that say a time. */
export const PERIOD_COLLARS = {
  // The wide pale collar that falls over the great sleeves, with a brooch.
  crinoline: (pen, tones) => {
    for (const [x, y] of [
      [-29, -7],
      [23, -6],
    ] as const)
      blob(
        pen,
        [
          [x - 13, 3],
          [x - 11, y - 6],
          [x, y - 10],
          [x + 11, y - 5],
          [x + 12, 3],
        ],
        tones.ink,
      );
    linen(
      pen,
      [
        [-28, -13],
        [-13, -22],
        [1, -18],
        [11, -16],
        [22, -10],
        [13, -2],
        [3, -9],
        [-12, -3],
      ],
      tones,
    );
    dot(pen, 3, -11, 3, tones.ink);
    dot(pen, 3, -11, 1.2, tones.paper);
    sweeps(pen, tones.mid, [
      [[-22, -12], [-16, -9], [-12, -4], 1],
      [[-2, -18], [-1, -14], [1, -12], 0.8],
      [[14, -12], [12, -8], [12, -5], 0.8],
    ]);
    sweeps(pen, tones.cut, [
      [[-40, -6], [-33, -14], [-22, -13], 1.2],
      [[21, -13], [30, -10], [33, -2], 1],
    ]);
  },
  // A low collar turned down, one row of plain buttons, the seam of the shoulder.
  fieldcoat: (pen, tones) => {
    blob(
      pen,
      [
        [-13, -27],
        [-3, -24],
        [8, -23],
        [13, -18],
        [3, -14],
        [-6, -18],
        [-15, -20],
      ],
      tones.ink,
    );
    line(
      pen,
      [
        [-14, -21],
        [-6, -18.6],
        [3, -14.6],
        [12, -18],
        [7, -23],
      ],
      tones.cut,
      1.1,
    );
    line(
      pen,
      [
        [5, -14],
        [8, 3],
      ],
      tones.mid,
      1,
    );
    for (const [x, y] of [
      [10, -9],
      [11, -2],
    ] as const)
      dot(pen, x, y, 1.8, tones.paper);
    sweeps(pen, tones.cut, [
      [[-33, -15], [-22, -19], [-12, -16], 0.9],
      [[-20, -13], [-17, -5], [-18, 3], 1.1],
      [[24, -11], [25, -4], [23, 3], 0.9],
    ]);
  },
  // A white neckcloth with its frill falling into the open coat, and a row of large buttons.
  skirted: (pen, tones) => {
    linen(
      pen,
      [
        [-7, -26],
        [9, -23],
        [8, -17],
        [15, -12],
        [9, -9],
        [13, -3],
        [6, -2],
        [8, 3],
        [-1, 3],
        [1, -13],
        [-8, -20],
      ],
      tones,
    );
    sweeps(pen, tones.mid, [
      [[4, -16], [9, -13], [11, -11], 0.7],
      [[3, -9], [7, -6], [9, -4], 0.7],
    ]);
    sweeps(pen, tones.cut, [
      [[-12, -22], [-6, -9], [-7, 3], 1.4],
      [[18, -14], [17, -6], [14, 3], 1.1],
      [[-30, -15], [-27, -7], [-27, 3], 0.9],
    ]);
    for (const [x, y] of [
      [23, -9],
      [23, -1],
    ] as const)
      dot(pen, x, y, 2, tones.paper);
  },
  // A kerchief folded round the shoulders over a laced bodice.
  bodice: (pen, tones) => {
    linen(
      pen,
      [
        [-24, -19],
        [-10, -23],
        [-2, -14],
        [9, -19],
        [20, -15],
        [8, -2],
        [-6, -5],
      ],
      tones,
    );
    sweeps(pen, tones.mid, [
      [[-18, -17], [-6, -9], [6, -4], 0.8],
      [[16, -14], [10, -9], [7, -4], 0.7],
    ]);
    for (const y of [-3, 1])
      line(
        pen,
        [
          [2, y],
          [11, y + 3],
        ],
        tones.paper,
        1,
      );
    sweeps(pen, tones.cut, [[[-20, -8], [-17, -2], [-18, 3], 0.9]]);
  },
  // The cape of the hood, its edge cut in points over the shoulders.
  hooded: (pen, { ink, cut }) => {
    blob(
      pen,
      [
        [-39, -4],
        [-30, -22],
        [-14, -30],
        [6, -22],
        [24, -18],
        [34, -6],
        [14, -4],
        [-12, -6],
      ],
      ink,
    );
    const edge: readonly Spot[] = [
      [-36, -5],
      [-30, 0],
      [-24, -6],
      [-17, -1],
      [-10, -7],
      [-3, -1],
      [4, -6],
      [11, 0],
      [18, -6],
      [25, -2],
      [31, -7],
    ];
    line(pen, edge, cut, 1.3);
    sweeps(pen, cut, [
      [[-24, -19], [-17, -12], [-15, -8], 1],
      [[4, -19], [10, -13], [12, -8], 0.8],
    ]);
  },
  kirtle: (pen, tones) => {
    sweeps(pen, tones.paper, [[[-13, -22], [0, -11], [11, -17], 1.3]]);
    sweeps(pen, tones.cut, [
      [[-22, -16], [-18, -6], [-19, 3], 1],
      [[14, -12], [16, -5], [15, 3], 0.8],
      [[-4, -10], [-2, -4], [-3, 3], 0.8],
    ]);
  },
  // A turned-down collar, a flap on the breast pocket and a shoulder strap.
  battledress: (pen, tones) => {
    const collar: readonly Spot[] = [
      [-13, -27],
      [3, -17],
      [13, -23],
      [15, -15],
      [6, -11],
      [-4, -14],
      [-16, -19],
    ];
    shape(pen, collar, tones.ink, 0.2);
    line(pen, [...collar, collar[0]!], tones.mid, 1.1);
    box(pen, 12, -6, 14, 3.4, tones.mid, 0.2);
    dot(pen, 19, -3, 1.3, tones.cut);
    line(
      pen,
      [
        [-24, -19],
        [-7, 3],
      ],
      tones.mid,
      4.4,
    );
    sweeps(pen, tones.cut, [[[7, -9], [8, -3], [8, 3], 0.9]]);
  },
} satisfies Readonly<Record<string, DrawCollar>>;
