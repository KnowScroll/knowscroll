import { blob, line } from '../../pen/marks.js';
import type { Pen } from '../../pen/pen.js';
import type { Tones } from '../../pen/tones.js';
import type { Wardrobe } from '../person/index.js';
import { sweeps } from '../carve.js';
import { linen, SHOULDERS, SLIGHT, type DrawCollar } from './cloth.js';
import { FINE_COLLARS } from './coats-fine.js';
import { OLD_COLLARS } from './coats-old.js';
import { PERIOD_COLLARS } from './coats-period.js';
import { PLAIN_COLLARS } from './coats-plain.js';

const NARROW: ReadonlySet<Wardrobe['coat']> = new Set([
  'dress',
  'girl-dress',
  'bustle',
  'crinoline',
  'gown',
  'jumper',
  'bodice',
  'kirtle',
]);

const COLLARS: Readonly<Record<Wardrobe['coat'], DrawCollar>> = {
  ...PLAIN_COLLARS,
  ...FINE_COLLARS,
  ...OLD_COLLARS,
  ...PERIOD_COLLARS,
  frockcoat: PLAIN_COLLARS.jacket,
  tee: PLAIN_COLLARS.jumper,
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
  // The crossed white belts of a soldier of the line.
  if (extras.includes('crossbelts')) {
    line(
      pen,
      [
        [-27, -18],
        [2, 3],
      ],
      tones.paper,
      4.4,
    );
    line(
      pen,
      [
        [24, -13],
        [0, 3],
      ],
      tones.paper,
      4.4,
    );
  }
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
