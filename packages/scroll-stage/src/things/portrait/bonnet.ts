/** The bonnet of about 1815 to 1865, cut large. */
import { blob, dot, line } from '../../pen/marks.js';
import type { Pen } from '../../pen/pen.js';
import type { Tones } from '../../pen/tones.js';
import { sweeps } from '../carve.js';

/** The crown behind and the deep brim that stands up round the face. */
function crownAndBrim(pen: Pen, { ink, cut, paper }: Tones): void {
  blob(
    pen,
    [
      [-34, -66],
      [-30, -86],
      [-12, -96],
      [8, -101],
      [30, -92],
      [19, -77],
      [2, -70],
      [-4, -52],
      [-25, -51],
    ],
    ink,
  );
  // The pale lining, seen where the brim turns towards us.
  blob(
    pen,
    [
      [29, -91],
      [19, -79],
      [6, -73],
      [-1, -62],
      [-2, -51],
      [3, -66],
      [13, -79],
    ],
    paper,
  );
  sweeps(pen, cut, [
    [[-26, -80], [-12, -91], [6, -95], 1.6],
    [[-24, -58], [-16, -74], [-3, -84], 1.2],
    [[-30, -66], [-27, -74], [-21, -80], 1],
  ]);
}

export function bonnetBig(pen: Pen, tones: Tones): void {
  crownAndBrim(pen, tones);
  const { ink, paper, mid } = tones;
  // A curl before the ear.
  sweeps(pen, ink, [
    [[2, -67], [-3, -58], [3, -52], 2.6],
    [[3, -52], [8, -53], [5, -58], 1.6],
  ]);
  // The ribbon, down past the jaw and tied in a bow at the throat.
  line(
    pen,
    [
      [-3, -55],
      [-1, -40],
      [8, -30],
    ],
    paper,
    3,
  );
  blob(
    pen,
    [
      [8, -30],
      [1, -34],
      [0, -26],
    ],
    paper,
  );
  blob(
    pen,
    [
      [8, -30],
      [16, -33],
      [15, -25],
    ],
    paper,
  );
  dot(pen, 8, -30, 2, mid);
}
