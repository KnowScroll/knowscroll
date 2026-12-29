/** The soldier's low cap of the later nineteenth century, cut large. */
import { blob, dot, line, shape } from '../../pen/marks.js';
import type { Pen } from '../../pen/pen.js';
import type { Tones } from '../../pen/tones.js';
import { sweeps } from '../carve.js';

/** Straight soft sides, a flat round top that tips forward, a band, a short glossy peak and its strap. No badge: it is of no army. */
export function kepiBig(pen: Pen, { ink, cut, mid, paper }: Tones): void {
  shape(
    pen,
    [
      [-24, -69],
      [-25, -82],
      [-20, -98],
      [25, -89],
      [19, -82],
      [18, -74],
    ],
    ink,
    0.15,
  );
  shape(
    pen,
    [
      [16, -77],
      [35, -68],
      [33, -65],
      [15, -70],
    ],
    ink,
    0.2,
  );
  // The top seen a little from above, and its seam.
  blob(
    pen,
    [
      [-20, -98],
      [-4, -98],
      [25, -89],
      [6, -91],
    ],
    mid,
  );
  line(
    pen,
    [
      [-19, -96],
      [5, -91.4],
      [24, -89],
    ],
    paper,
    1.4,
  );
  bandAndCuts(pen, { ink, cut, mid, paper });
}

/** The band, the strap buttoned across above the peak, and the folds of the cloth. */
function bandAndCuts(pen: Pen, { cut, mid, paper }: Tones): void {
  line(
    pen,
    [
      [-24, -76],
      [-3, -79],
      [18, -80],
    ],
    cut,
    1,
  );
  line(
    pen,
    [
      [-23, -71],
      [-3, -74],
      [18, -76],
    ],
    mid,
    2.6,
  );
  dot(pen, 8, -75.4, 1.8, paper);
  sweeps(pen, cut, [
    [[-19, -82], [-17, -88], [-12, -92], 1],
    [[13, -81], [16, -84], [19, -86], 0.8],
  ]);
  sweeps(pen, paper, [[[20, -73], [27, -70], [32, -67], 0.9]]);
}
