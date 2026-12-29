/** The hats, hoods and helmets of a certain time, cut large. */
import { blob, dot, line, shape, type Spot } from '../../pen/marks.js';
import type { Pen } from '../../pen/pen.js';
import type { Tones } from '../../pen/tones.js';
import { sweeps } from '../carve.js';

function linen(pen: Pen, spots: readonly Spot[], { ink, paper }: Tones): void {
  blob(pen, spots, paper);
  line(pen, [...spots, spots[0]!], ink, 1.2);
}

/** The brim cocked to a point before and behind, edged with braid, a cockade on the side. */
export function tricornHat(pen: Pen, { ink, cut, paper }: Tones): void {
  shape(
    pen,
    [
      [-38, -94],
      [-21, -88],
      [-17, -100],
      [2, -102],
      [13, -92],
      [40, -87],
      [22, -73],
      [0, -72],
      [-24, -75],
    ],
    ink,
    0.3,
  );
  line(
    pen,
    [
      [-34, -91],
      [-19, -80],
      [1, -83],
      [18, -80],
      [35, -85.6],
    ],
    paper,
    2.2,
  );
  dot(pen, 7, -90, 3.4, paper);
  dot(pen, 7, -90, 1.2, ink);
  sweeps(pen, cut, [
    [[-13, -97], [-4, -100], [6, -96], 1],
    [[-30, -84], [-18, -76], [-4, -76], 0.9],
  ]);
}

/** A full round cap of linen with a frill round the face. */
export function mobCap(pen: Pen, tones: Tones): void {
  linen(
    pen,
    [
      [19, -73],
      [15, -90],
      [0, -100],
      [-20, -99],
      [-32, -85],
      [-30, -64],
      [-35, -52],
      [-23, -57],
      [-16, -70],
      [0, -74],
      [14, -68],
    ],
    tones,
  );
  line(
    pen,
    [
      [-28, -68],
      [-14, -79],
      [3, -81],
      [18, -76],
    ],
    tones.ink,
    4,
  );
  // The frill: a row of small gathers below the ribbon, at the brow and at the nape.
  linen(
    pen,
    [
      [17, -74],
      [21, -68],
      [17, -66],
      [16, -62],
      [11, -66],
      [13, -73],
    ],
    tones,
  );
  linen(
    pen,
    [
      [-28, -69],
      [-24, -62],
      [-28, -58],
      [-27, -52],
      [-33, -53],
      [-36, -48],
      [-36, -58],
      [-32, -68],
    ],
    tones,
  );
  sweeps(pen, tones.mid, [
    [[-21, -93], [-25, -86], [-25, -79], 1.2],
    [[-8, -95], [-9, -89], [-7, -85], 1],
    [[7, -92], [7, -87], [10, -83], 0.9],
  ]);
}

export function hoodBig(pen: Pen, { ink, cut }: Tones): void {
  blob(
    pen,
    [
      [20, -73],
      [9, -89],
      [-10, -94],
      [-27, -84],
      [-38, -70],
      [-44, -46],
      [-43, -22],
      [-33, -42],
      [-25, -54],
      [-23, -36],
      [-8, -23],
      [13, -30],
      [5, -36],
      [-7, -46],
      [-9, -62],
      [2, -72],
      [10, -72],
    ],
    ink,
  );
  line(
    pen,
    [
      [18, -73],
      [1, -70],
      [-7, -60],
      [-5, -46],
      [6, -36],
    ],
    cut,
    1.3,
  );
  sweeps(pen, cut, [
    [[7, -86], [-16, -90], [-32, -68], 1.2],
    [[-33, -62], [-40, -46], [-40, -32], 1],
    [[-20, -46], [-18, -36], [-9, -28], 0.9],
  ]);
}

export function headClothBig(pen: Pen, tones: Tones): void {
  linen(
    pen,
    [
      [20, -74],
      [11, -87],
      [-7, -92],
      [-23, -83],
      [-28, -60],
      [-37, -28],
      [-26, -19],
      [-7, -28],
      [-10, -48],
      [-7, -66],
      [4, -74],
      [13, -73],
    ],
    tones,
  );
  sweeps(pen, tones.mid, [
    [[-17, -73], [-22, -54], [-30, -30], 1.4],
    [[-9, -60], [-15, -44], [-13, -30], 1],
    [[-8, -86], [4, -86], [13, -78], 0.8],
  ]);
}

export function steelHelmet(pen: Pen, { ink, mid, paper }: Tones): void {
  blob(
    pen,
    [
      [-25, -68],
      [-23, -90],
      [-5, -101],
      [14, -95],
      [22, -80],
      [34, -71],
      [31, -68],
      [8, -73],
      [-14, -71],
      [-24, -58],
      [-35, -55],
      [-32, -62],
    ],
    ink,
  );
  // The chin strap, from under the brim.
  line(
    pen,
    [
      [-7, -71],
      [-3, -54],
      [5, -37],
      [13, -33],
    ],
    mid,
    2.2,
  );
  sweeps(pen, paper, [
    [[-16, -85], [-7, -95], [6, -93], 2],
    [[-27, -63], [-6, -78], [29, -72], 0.9],
  ]);
}

export function combatHelmet(pen: Pen, { ink, mid, paper }: Tones): void {
  blob(
    pen,
    [
      [-28, -52],
      [-28, -82],
      [-10, -98],
      [10, -96],
      [23, -83],
      [22, -72],
      [2, -73],
      [-8, -56],
    ],
    ink,
  );
  // The mount for a night glass over the brow.
  blob(
    pen,
    [
      [16, -93],
      [29, -91],
      [30, -78],
      [22, -79],
    ],
    ink,
  );
  line(
    pen,
    [
      [-25, -73],
      [20, -81],
    ],
    mid,
    2.6,
  );
  line(
    pen,
    [
      [-6, -62],
      [6, -34],
      [13, -33],
    ],
    mid,
    2.2,
  );
  sweeps(pen, paper, [[[-21, -83], [-13, -92], [0, -94], 1.4]]);
  sweeps(pen, mid, [
    [[-18, -68], [-12, -66], [-8, -61], 2.4],
    [[2, -88], [8, -87], [12, -84], 2],
  ]);
}
