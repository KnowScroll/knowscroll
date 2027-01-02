import { blob, line } from '../../pen/marks.js';
import type { Pen } from '../../pen/pen.js';
import type { Tones } from '../../pen/tones.js';
import { sweeps } from '../carve.js';

/** A silk hat that sits on the skull: its curled brim follows the line of the hair, its crown stays in the picture. */
export function topHat(pen: Pen, { ink, cut, paper }: Tones): void {
  blob(
    pen,
    [
      [-19, -72],
      [-22, -97],
      [-4, -100],
      [15, -98],
      [13, -74],
    ],
    ink,
  );
  blob(
    pen,
    [
      [-28, -70],
      [-23, -74],
      [-3, -76],
      [17, -77],
      [25, -81],
      [24, -74],
      [16, -71],
      [-3, -69],
      [-22, -67],
    ],
    ink,
  );
  line(
    pen,
    [
      [-19, -77],
      [-3, -79],
      [13, -78.6],
    ],
    paper,
    2.4,
  );
  sweeps(pen, cut, [
    [[-16, -83], [-17, -91], [-18, -96], 1.4],
    [[-10, -82], [-11, -90], [-11, -97], 0.8],
    [[-25, -69.6], [-3, -73], [23, -77], 0.9],
  ]);
}

/** A lady's hat: a wide brim tipped over the brow, and a white ostrich feather curling back from the crown. */
export function featheredHat(pen: Pen, { ink, cut, paper }: Tones): void {
  blob(
    pen,
    [
      [-17, -74],
      [-16, -88],
      [-2, -92],
      [11, -88],
      [13, -78],
    ],
    ink,
  );
  blob(
    pen,
    [
      [-31, -70],
      [-10, -78],
      [12, -82],
      [33, -77],
      [31, -73],
      [10, -74],
      [-10, -70],
      [-28, -65],
    ],
    ink,
  );
  line(
    pen,
    [
      [-17, -79],
      [-2, -82],
      [12, -83],
    ],
    paper,
    2,
  );
  blob(
    pen,
    [
      [7, -86],
      [1, -94],
      [-11, -98],
      [-24, -97],
      [-35, -90],
      [-38, -79],
      [-33, -73],
      [-32, -80],
      [-27, -86],
      [-15, -87],
      [-3, -85],
    ],
    paper,
  );
  pen.stroke(ink, 0.9);
  // The quill, and the barbs that hang from it on both sides.
  sweeps(pen, ink, [
    [[6, -87], [-18, -99], [-35, -77], 1],
    [[-3, -92], [-4, -89], [-8, -87], 0.6],
    [[-11, -94], [-13, -90], [-17, -88], 0.6],
    [[-20, -94], [-22, -89], [-26, -87], 0.6],
    [[-28, -90], [-31, -84], [-33, -79], 0.6],
    [[-8, -93], [-12, -97], [-17, -97], 0.6],
    [[-23, -92], [-29, -94], [-33, -89], 0.6],
  ]);
  sweeps(pen, cut, [[[-24, -69], [2, -77], [29, -75.6], 0.9]]);
}
