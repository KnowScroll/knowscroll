import { blob, box, dot, line, shape, type Spot } from '../../pen/marks.js';
import type { Pen } from '../../pen/pen.js';
import type { Tones } from '../../pen/tones.js';
import type { Wardrobe } from '../person/index.js';
import { sweeps } from './carve.js';

type Coat = Wardrobe['coat'];
type DrawCollar = (pen: Pen, tones: Tones) => void;

const SHOULDERS: readonly Spot[] = [
  [-41, 3],
  [-37, -12],
  [-27, -20.6],
  [-14, -24],
  [-2, -20],
  [9, -18.4],
  [20, -17],
  [31, -10],
  [36, 3],
];
/** Narrower, for a woman or a child. */
const SLIGHT: readonly Spot[] = [
  [-31, 3],
  [-28, -11],
  [-20, -19],
  [-11, -22],
  [-2, -18.6],
  [7, -17],
  [15, -15],
  [23, -8],
  [26, 3],
];
const NARROW: ReadonlySet<Coat> = new Set(['dress', 'girl-dress', 'bustle', 'gown']);

/** A white collar with a black edge. */
function linen(pen: Pen, spots: readonly Spot[], tones: Tones): void {
  shape(pen, spots, tones.paper, 0.2);
  line(pen, [...spots, spots[0]!], tones.ink, 0.9);
}

const lapels: DrawCollar = (pen, { cut }) =>
  sweeps(pen, cut, [
    [[-9, -23], [1, -13], [11, 2], 1.5],
    [[13, -17], [14, -9], [11, 2], 0.9],
    [[-27, -18], [-26, -8], [-22, 2], 1],
    [[-18, -21], [-14, -13], [-12, -5], 0.8],
  ]);

const COLLARS: Readonly<Record<Coat, DrawCollar>> = {
  jacket: (pen, tones) => {
    lapels(pen, tones);
    linen(
      pen,
      [
        [-5, -23],
        [6, -18.6],
        [10, -22],
        [8, -14],
        [1, -15],
      ],
      tones,
    );
  },
  tails: (pen, tones) => {
    lapels(pen, tones);
    linen(
      pen,
      [
        [-4, -24],
        [8, -20],
        [15, -23],
        [13, -15],
        [17, -7],
        [10, -2],
        [5, -13],
      ],
      tones,
    );
    sweeps(pen, tones.mid, [[[6, -18], [11, -13], [12, -5], 0.8]]);
    // The high collar of the coat.
    blob(
      pen,
      [
        [-13, -33],
        [-8, -27],
        [1, -15],
        [-9, -17],
        [-15, -25],
      ],
      tones.ink,
    );
    sweeps(pen, tones.cut, [[[-12, -30], [-7, -22], [-1, -17], 0.9]]);
  },
  shirt: (pen, tones) => {
    linen(
      pen,
      [
        [-7, -23],
        [1, -17],
        [5, -24],
        [9, -16],
        [6, -6],
        [-2, -15],
      ],
      tones,
    );
    sweeps(pen, tones.cut, [
      [[-19, -22], [-13, -10], [-12, 2], 1.6],
      [[14, -16], [16, -8], [15, 2], 1.4],
      [[-28, -15], [-25, -7], [-25, 2], 0.8],
    ]);
  },
  smock: (pen, tones) => {
    linen(
      pen,
      [
        [-9, -23],
        [2, -17.6],
        [8, -22],
        [6, -15.6],
        [-3, -16],
      ],
      tones,
    );
    sweeps(pen, tones.cut, [
      [[-18, -20], [-16, -8], [-19, 2], 0.9],
      [[-10, -16], [-8, -7], [-9, 2], 0.9],
      [[-1, -13], [0, -6], [-1, 2], 0.9],
      [[8, -13], [9, -6], [10, 2], 0.9],
      [[-30, -10], [-3, -10.6], [24, -8], 0.8],
    ]);
  },
  military: (pen, tones) => {
    box(pen, -10, -27, 16, 9, tones.ink, 0.2);
    line(
      pen,
      [
        [-9.6, -26.4],
        [5.6, -24.6],
      ],
      tones.paper,
      1.3,
    );
    line(
      pen,
      [
        [-9.4, -20],
        [5, -18.6],
      ],
      tones.paper,
      0.9,
    );
    line(
      pen,
      [
        [-22, -23],
        [22, 3],
      ],
      tones.paper,
      4,
    );
    line(
      pen,
      [
        [-33, -17.6],
        [-13, -23],
      ],
      tones.paper,
      2.2,
    );
    for (let strand = 0; strand < 7; strand += 1)
      line(
        pen,
        [
          [-32 + strand * 2.6, -16.6 - strand * 0.8],
          [-33.4 + strand * 2.6, -8.6 - strand * 0.6],
        ],
        tones.paper,
        1,
      );
    for (const y of [-12, -4]) dot(pen, 12, y, 1.4, tones.paper);
  },
  sailor: (pen, tones) => {
    linen(
      pen,
      [
        [-31, -17],
        [-12, -27],
        [-4, -17],
        [-14, -1],
        [-33, -4],
      ],
      tones,
    );
    line(
      pen,
      [
        [-28, -15],
        [-29.4, -6.4],
        [-15.4, -4],
        [-8, -16],
      ],
      tones.ink,
      1.1,
    );
    sweeps(pen, tones.paper, [
      [[-5, -18], [3, -10], [8, -3], 1.8],
      [[11, -18], [11, -10], [8, -3], 1.3],
    ]);
  },
  hoodie: (pen, tones) => {
    blob(
      pen,
      [
        [-32, -21],
        [-26, -33],
        [-14, -34],
        [-6, -22],
        [-16, -14],
        [-28, -12],
      ],
      tones.ink,
    );
    sweeps(pen, tones.cut, [
      [[-29, -21], [-22, -31], [-10, -27], 1.3],
      [[-25, -16], [-17, -20], [-9, -21], 0.9],
      [[-8, -20], [2, -12], [13, -17], 1.2],
    ]);
    line(
      pen,
      [
        [2, -13],
        [4, 2],
      ],
      tones.paper,
      1,
    );
    line(
      pen,
      [
        [9, -15],
        [13, 1],
      ],
      tones.paper,
      1,
    );
    dot(pen, 4, 2, 1.4, tones.paper);
  },
  armour: (pen, { cut }) => {
    sweeps(
      pen,
      cut,
      [-19, -12, -5].map((y, index) => [[-35 + index, y + 6], [-16, y - 3], [4, y + 3], 1.3] as const),
    );
    sweeps(pen, cut, [
      [[5, -14], [16, -13], [28, -7], 1],
      [[6, -8], [17, -7], [30, -1], 1],
      [[4, -16], [5, -6], [3, 2], 0.8],
    ]);
    dot(pen, 8, -12, 1.6, cut);
  },
  greatcoat: (pen, tones) => {
    lapels(pen, tones);
    blob(
      pen,
      [
        [-16, -34],
        [-9, -26],
        [0, -18],
        [-6, -12],
        [-18, -20],
      ],
      tones.ink,
    );
    sweeps(pen, tones.cut, [[[-14.6, -31], [-8, -22], [-2, -17], 1.2]]);
    for (const y of [-7, 0]) dot(pen, 16, y, 1.5, tones.cut);
  },
  labcoat: (pen, tones) => {
    linen(pen, SHOULDERS, tones);
    linen(
      pen,
      [
        [-7, -20.6],
        [4, -16.6],
        [11, -19],
        [9, -9],
        [3, -8],
      ],
      tones,
    );
    line(
      pen,
      [
        [-13, -23.6],
        [-2, -8],
        [6, 3],
      ],
      tones.ink,
      1.2,
    );
    line(
      pen,
      [
        [19, -16],
        [11, -5],
        [6, 3],
      ],
      tones.ink,
      1.2,
    );
    sweeps(pen, tones.mid, [
      [[-30, -14], [-29, -6], [-28, 3], 1.1],
      [[24, -11], [26, -4], [26, 3], 0.9],
    ]);
    line(
      pen,
      [
        [-22, -6],
        [-12, -7],
      ],
      tones.ink,
      0.9,
    );
  },
  cape: (pen, tones) => {
    sweeps(pen, tones.cut, [
      [[-20, -22], [-18, -9], [-24, 3], 1.4],
      [[-7, -17], [-6, -6], [-10, 3], 1.2],
      [[10, -15], [15, -7], [16, 3], 1.1],
    ]);
    dot(pen, 4, -14.6, 3, tones.paper);
    dot(pen, 4, -14.6, 1.1, tones.ink);
  },
  dress: (pen, tones) => {
    sweeps(pen, tones.paper, [[[-12, -22], [0, -8], [11, -17], 1.2]]);
    sweeps(pen, tones.cut, [
      [[-22, -16], [-19, -6], [-20, 3], 0.9],
      [[16, -12], [17, -5], [16, 3], 0.8],
    ]);
    dot(pen, 1, -8.6, 2, tones.paper);
    dot(pen, 1, -8.6, 0.8, tones.ink);
  },
  'girl-dress': (pen, tones) => {
    linen(
      pen,
      [
        [-13, -23],
        [-3, -18],
        [5, -15.6],
        [12, -17],
        [9, -9],
        [2, -12],
        [-6, -9],
        [-13, -14],
      ],
      tones,
    );
    sweeps(pen, tones.cut, [[[-20, -14], [-18, -5], [-20, 3], 0.9]]);
  },
  bustle: (pen, tones) => {
    for (const [x, y] of [
      [-10, -27],
      [-6.4, -24],
      [-2.4, -22],
      [2, -20.6],
      [6, -20.6],
    ] as const)
      dot(pen, x, y, 2.6, tones.ink);
    sweeps(pen, tones.paper, [[[-10, -25], [-2, -19], [8, -18.4], 0.9]]);
    for (const y of [-12, -6, 0]) dot(pen, 8 + y * 0.1, y, 1.1, tones.cut);
    sweeps(pen, tones.cut, [
      [[-22, -17], [-14, -8], [-14, 3], 1.1],
      [[18, -10], [14, -4], [13, 3], 0.9],
    ]);
  },
  gown: (pen, tones) => {
    sweeps(pen, tones.paper, [[[-12, -22], [-1, -5], [10, -17], 1.6]]);
    for (const x of [-9, -5, -1, 3, 7]) dot(pen, x, -12 + Math.abs(x + 1) * -0.7, 1.2, tones.paper);
    sweeps(pen, tones.cut, [
      [[-23, -16], [-19, -6], [-21, 3], 1],
      [[17, -11], [18, -4], [17, 3], 0.9],
    ]);
  },
  habit: (pen, tones) => {
    blob(
      pen,
      [
        [-29, -20],
        [-24, -35],
        [-13, -34],
        [-6, -22],
        [-14, -12],
        [-24, -12],
      ],
      tones.ink,
    );
    sweeps(pen, tones.cut, [
      [[-26, -21], [-20, -32], [-10, -28], 1.3],
      [[-15, -28], [-8, -14], [8, -12], 1.4],
      [[13, -18], [8, -8], [2, 3], 1],
      [[-30, -9], [-28, -3], [-29, 3], 0.8],
    ]);
  },
  royal: (pen, tones) => {
    blob(
      pen,
      [
        [-35, -9],
        [-25, -23],
        [-13, -28],
        [0, -18],
        [14, -19],
        [27, -9],
        [22, -1],
        [4, -4],
        [-14, -9],
        [-28, -1],
      ],
      tones.paper,
    );
    pen.stroke(tones.ink, 0.9);
    for (const [x, y] of [
      [-27, -11],
      [-20, -19],
      [-18, -11],
      [-10, -20],
      [-8, -12],
      [2, -10],
      [11, -13],
      [19, -9],
    ] as const)
      sweeps(pen, tones.ink, [[[x, y], [x - 0.3, y + 2.4], [x + 0.4, y + 4.6], 1.3]]);
    sweeps(pen, tones.cut, [[[-6, -2], [4, 1], [16, -1], 1]]);
  },
};

/** The standing lace of a queen, behind the neck; it goes on before the head. */
export function drawRuff(pen: Pen, { coat }: Wardrobe, tones: Tones): void {
  if (coat !== 'gown') return;
  linen(
    pen,
    [
      [-10, -22],
      [-32, -28],
      [-30, -34],
      [-34, -40],
      [-27, -42],
      [-28, -50],
      [-20, -48],
      [-16, -54],
      [-12, -45],
    ],
    tones,
  );
  sweeps(pen, tones.ink, [
    [[-11, -25], [-22, -32], [-30, -39], 0.8],
    [[-11, -28], [-18, -38], [-24, -47], 0.8],
    [[-10, -30], [-14, -41], [-16, -50], 0.7],
  ]);
}

/** Shoulders and collar, over the foot of the neck. */
export function drawBust(pen: Pen, { coat, height, extras }: Wardrobe, tones: Tones): void {
  blob(pen, NARROW.has(coat) || height < 0.8 ? SLIGHT : SHOULDERS, tones.ink);
  COLLARS[coat](pen, tones);
  if (extras.includes('braces'))
    line(
      pen,
      [
        [-4, -16],
        [5, 3],
      ],
      tones.cut,
      1.5,
    );
  // The bib of an apron and its straps; on a dress they would read as something hung round the neck.
  if (extras.includes('apron') && coat !== 'dress') {
    sweeps(pen, tones.paper, [
      [[-12, -22], [-9, -13], [-4, -7], 1.1],
      [[19, -15], [18, -11], [17, -8], 1.1],
    ]);
    linen(
      pen,
      [
        [-5, -8],
        [7, -6],
        [19, -9],
        [24, 3],
        [-8, 3],
      ],
      tones,
    );
    sweeps(pen, tones.mid, [[[5, -4], [6, 0], [5, 3], 0.8]]);
  }
  if (extras.includes('shawl')) {
    blob(
      pen,
      [
        [-31, -14],
        [-14, -30],
        [2, -16],
        [16, -16],
        [6, -2],
        [-14, 3],
      ],
      tones.ink,
    );
    line(
      pen,
      [
        [-28, -13],
        [-13, -2],
        [4, -3],
        [14, -13],
      ],
      tones.cut,
      1.2,
      [1.6, 2.2],
    );
  }
}
