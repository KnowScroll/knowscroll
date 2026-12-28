import { blob, cuts, dot, type Spot } from '../../pen/marks.js';
import type { Pen } from '../../pen/pen.js';
import type { Tones } from '../../pen/tones.js';
import type { Wardrobe } from '../person/index.js';
import { sweeps, type Sweep } from '../carve.js';
import { jawed } from './profile.js';

/** The hair that falls behind the head and neck. */
export function drawHairBehind(pen: Pen, { hair }: Wardrobe, { ink, cut }: Tones): void {
  if (hair === 'bun') {
    dot(pen, -23, -58, 10.5, ink);
    sweeps(pen, cut, [
      [[-31, -60], [-26, -66], [-19, -64], 0.9],
      [[-30, -55], [-26, -51], [-19, -52], 0.8],
      [[-27.6, -60], [-24, -61.6], [-20, -58], 0.7],
    ]);
  }
  if (hair === 'long') {
    blob(
      pen,
      [
        [-8, -82],
        [-23, -72],
        [-26, -52],
        [-25, -38],
        [-31, -24],
        [-19, -18],
        [-8, -24],
        [-6, -44],
      ],
      ink,
    );
    sweeps(pen, cut, [
      [[-21, -66], [-23, -48], [-27, -27], 1],
      [[-17, -58], [-18, -40], [-21, -23], 0.9],
      [[-12, -52], [-12, -36], [-13, -24], 0.7],
    ]);
  }
}

const SKULL_HAIR: readonly Spot[] = [
  [-22.6, -56],
  [-22.8, -70],
  [-15, -82],
  [-1, -88.6],
  [12, -84.6],
  [17.6, -76],
  [11, -76.6],
  [4, -74],
  [0, -66],
  [-6.4, -66],
  [-9.6, -59],
  [-9, -50],
  [-13.6, -48.6],
  [-18, -46],
];

/** Strands that follow the skull from the brow to the nape. */
const STRANDS: readonly Sweep[] = [
  [[12, -82], [-3, -84.6], [-18, -73], 0.95],
  [[13.6, -78.4], [-1, -79.6], [-19.6, -63], 0.85],
  [[6, -76], [-6, -74], [-20, -56], 0.8],
  [[0, -71], [-9, -68.6], [-16.6, -52], 0.75],
  [[-6, -67.6], [-11, -62], [-11, -51], 0.6],
  [[4, -86], [-8, -86], [-17, -79], 0.55],
];

function drawBraid(pen: Pen, { ink, cut, paper }: Tones): void {
  const knots: readonly Spot[] = [
    [-13, -49],
    [-14, -41.6],
    [-13.6, -34.4],
    [-12, -27.6],
    [-9.6, -21.4],
    [-7.4, -16],
  ];
  knots.forEach(([x, y], index) => {
    dot(pen, x, y, 4.9 - index * 0.35, ink);
    sweeps(pen, cut, [[[x - 3.2, y - 2], [x, y + 0.6], [x + 3, y - 2.2], 0.8]]);
  });
  cuts(pen, paper, [[-10.4, -12.8, 7, 1.5, 0.3]]);
  blob(
    pen,
    [
      [-7.6, -13],
      [-9, -6],
      [-5.6, -8],
      [-3.4, -5.4],
      [-4, -12],
    ],
    ink,
  );
}

export function drawHairOver(pen: Pen, { hair, hat }: Wardrobe, tones: Tones): void {
  const { ink, cut, paper } = tones;
  if (hair === 'bald' || hair === 'tonsure') {
    // A ring of hair round a bare crown.
    blob(
      pen,
      [
        [-22.4, -54],
        [-23, -70],
        [-18, -73],
        [-8, -71],
        [0, -73],
        [1, -68],
        [-7, -65],
        [-9.6, -51],
        [-17, -46],
      ],
      ink,
    );
    sweeps(pen, cut, [
      [[-2, -71], [-14, -70], [-21, -60], 0.75],
      [[-5, -67.6], [-13, -64], [-15, -52], 0.65],
      [[-20, -66], [-21.4, -58], [-19, -50], 0.55],
    ]);
    sweeps(pen, hair === 'tonsure' ? paper : cut, [[[-13, -78], [-2, -82.6], [9, -78], hair === 'tonsure' ? 3 : 1.2]]);
    return;
  }
  blob(pen, SKULL_HAIR, ink);
  if (hat === 'none' || hair !== 'short') sweeps(pen, cut, STRANDS);
  else sweeps(pen, cut, STRANDS.slice(2, 5));
  if (hair === 'tousled') {
    blob(
      pen,
      [
        [-6, -86],
        [1, -94],
        [6, -88.6],
        [15, -92],
        [15.6, -85],
        [22, -83],
        [15, -77],
      ],
      ink,
    );
    sweeps(pen, cut, [
      [[-1, -88], [4, -90.6], [8, -87], 0.8],
      [[8, -84], [14, -88], [17, -85.6], 0.7],
    ]);
  }
  if (hair === 'plaits') drawBraid(pen, tones);
}

/** A beard from the ear round the jaw; it goes down with the jaw in a shout. */
export function drawBeard(pen: Pen, beard: 'dark' | 'white', shout: number, { ink, cut, paper }: Tones): void {
  const drop = shout * 0.4;
  const spots: readonly Spot[] = [
    [-7, -52],
    [-1, -45],
    [8, -45.6],
    [15, -46.6],
    [23, -43.4],
    [18.6, -42],
    jawed([14, -40], drop),
    jawed([22.6, -35], drop),
    jawed([21, -24], drop),
    jawed([15, -15], drop),
    jawed([8, -19], drop),
    jawed([1, -30], drop),
    [-6, -40],
  ];
  const white = beard === 'white';
  blob(pen, spots, white ? paper : ink);
  if (white) pen.stroke(ink, 1);
  const strand = white ? ink : cut;
  sweeps(pen, strand, [
    [[-4, -46], [2, -34], jawed([11, -20], drop), 0.85],
    [[3, -43], [9, -34], jawed([16, -21], drop), 0.85],
    [jawed([13, -38], drop), jawed([17, -31], drop), jawed([18.6, -24], drop), 0.7],
    [[0, -38], [1.6, -31], jawed([6, -24], drop), 0.6],
    // The moustache.
    [[9, -44], [15, -46.2], [21.4, -43.6], 0.8],
  ]);
}
