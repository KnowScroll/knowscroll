import { blob, dot, line, ring, type Spot } from '../../pen/marks.js';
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
  if (hair === 'ponytail') {
    // Tied high at the back, and swinging out clear of the neck.
    blob(
      pen,
      [
        [-14, -80],
        [-28, -79],
        [-37, -68],
        [-36, -50],
        [-40, -34],
        [-29, -44],
        [-25, -60],
        [-20, -68],
      ],
      ink,
    );
    sweeps(pen, cut, [
      [[-24, -77], [-34, -66], [-33, -46], 1],
      [[-24, -70], [-29, -60], [-30, -50], 0.8],
    ]);
  }
  if (hair === 'queue') {
    // Drawn back and tied at the nape with a broad black ribbon.
    blob(
      pen,
      [
        [-14, -62],
        [-25, -52],
        [-31, -38],
        [-29, -24],
        [-36, -13],
        [-25, -18],
        [-20, -32],
        [-17, -45],
        [-10, -50],
      ],
      ink,
    );
    dot(pen, -23, -46, 5.4, ink);
    sweeps(pen, cut, [
      [[-20, -55], [-27, -46], [-26, -32], 1],
      [[-27, -48], [-23, -44], [-18, -45], 1.2],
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

/** A ribbon tied in a bow: two loops and two short ends. */
function bow(pen: Pen, [x, y]: Spot, { ink, paper }: Tones): void {
  for (const side of [-1, 1]) {
    blob(
      pen,
      [
        [x, y],
        [x + side * 7, y - 6],
        [x + side * 10, y - 1],
        [x + side * 7, y + 3],
      ],
      paper,
    );
    pen.stroke(ink, 0.9);
    line(
      pen,
      [
        [x, y],
        [x + side * 4, y + 9],
      ],
      paper,
      2.4,
    );
  }
  dot(pen, x, y, 2.4, paper);
  ring(pen, x, y, 2.4, 0.8, ink);
}

/** A plait that swings out behind, clear of neck and shoulder, with a bow at its end and another on the head. */
function drawPlait(pen: Pen, tones: Tones): void {
  const knots: readonly Spot[] = [
    [-20, -51],
    [-25, -45],
    [-29, -38.6],
    [-31.6, -31.6],
    [-32.6, -24.6],
  ];
  knots.forEach(([x, y], index) => {
    dot(pen, x, y, 5.4 - index * 0.35, tones.ink);
    sweeps(pen, tones.cut, [[[x - 3.6, y - 2], [x, y + 0.8], [x + 3.4, y - 2.4], 0.9]]);
  });
  bow(pen, [-33, -18], tones);
  bow(pen, [-6, -86], tones);
}

/** Bald on top, and behind the ear a ragged fringe of white. */
function drawSilverHair(pen: Pen, { ink, cut, paper }: Tones): void {
  blob(
    pen,
    [
      [-15, -68],
      [-21, -72],
      [-22, -66],
      [-25, -60],
      [-22.6, -56],
      [-24, -49],
      [-19, -48],
      [-17, -43],
      [-13, -49],
      [-12, -57],
      [-13, -63],
    ],
    paper,
  );
  pen.stroke(ink, 0.9);
  sweeps(pen, ink, [
    [[-15, -67], [-21, -62], [-22, -54], 0.7],
    [[-14, -61], [-18, -55], [-18, -46], 0.7],
  ]);
  sweeps(pen, cut, [[[-13, -78], [-2, -82.6], [9, -78], 1.2]]);
}

export function drawHairOver(pen: Pen, { hair, hat }: Wardrobe, tones: Tones): void {
  const { ink, cut, paper } = tones;
  if (hair === 'silver') {
    drawSilverHair(pen, tones);
    return;
  }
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
  if (hair === 'plaits') drawPlait(pen, tones);
}

/** A king's: broad and square, down over the chest. */
function drawFullBeard(pen: Pen, drop: number, { ink, cut }: Tones): void {
  blob(
    pen,
    [
      [-9, -54],
      [0, -45],
      [13, -46],
      [25, -43.4],
      [19, -41],
      jawed([15, -40], drop),
      jawed([27, -34], drop),
      jawed([28, -18], drop),
      jawed([19, -5], drop),
      jawed([6, -7], drop),
      jawed([-4, -22], drop),
      [-9, -40],
    ],
    ink,
  );
  sweeps(pen, cut, [
    [[-6, -46], [-2, -28], jawed([8, -13], drop), 1],
    [[1, -43], [6, -28], jawed([15, -11], drop), 1],
    [jawed([12, -38], drop), jawed([20, -28], drop), jawed([21, -13], drop), 0.9],
    [jawed([20, -35], drop), jawed([26, -28], drop), jawed([24, -18], drop), 0.7],
    [[9, -44], [16, -46.4], [23, -43.6], 0.9],
  ]);
}

/** A beard from the ear round the jaw; it goes down with the jaw in a shout. */
export function drawBeard(pen: Pen, beard: Exclude<Wardrobe['beard'], 'none'>, shout: number, tones: Tones): void {
  if (beard === 'full') {
    drawFullBeard(pen, shout * 0.4, tones);
    return;
  }
  const { ink, cut, paper } = tones;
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
