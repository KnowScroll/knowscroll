import { blob, dot, line, type Spot } from '../../pen/marks.js';
import type { Pen } from '../../pen/pen.js';
import type { Tones } from '../../pen/tones.js';
import { sweeps } from '../carve.js';

function iron(pen: Pen, spots: readonly Spot[], { ink, mid }: Tones): void {
  blob(pen, spots, mid);
  line(pen, [...spots, spots[0]!], ink, 1.6);
}

/** A knight's helmet with the visor pushed up, so that the face can still wake, sleep and shout. */
export function knightHelm(pen: Pen, tones: Tones): void {
  const { ink, paper } = tones;
  // The plume streams back from the crown.
  blob(
    pen,
    [
      [-6, -92],
      [-15, -101],
      [-30, -101],
      [-39, -91],
      [-41, -80],
      [-33, -87],
      [-22, -90],
      [-12, -86],
    ],
    ink,
  );
  sweeps(pen, tones.cut, [
    [[-11, -94], [-26, -100], [-38, -87], 1],
    [[-12, -90], [-26, -94], [-36, -86], 0.8],
  ]);
  // Skull, neck guard and the plate along the jaw: the face is left open in front.
  iron(
    pen,
    [
      [-23, -34],
      [-27, -60],
      [-22, -80],
      [-7, -92],
      [11, -90],
      [22, -78],
      [21, -69],
      [6, -71],
      [-4, -66],
      [-6, -54],
      [-3, -40],
      [-6, -33],
    ],
    tones,
  );
  // The visor, a pointed snout, stands up and forward from its pivot above the brow.
  iron(
    pen,
    [
      [-4, -80],
      [2, -92],
      [16, -98],
      [34, -94],
      [22, -86],
      [23, -76],
      [8, -77],
    ],
    tones,
  );
  line(
    pen,
    [
      [6, -88],
      [24, -92],
    ],
    ink,
    2.2,
  );
  for (const [x, y] of [
    [11, -82],
    [16, -83],
    [20.6, -81],
  ] as const)
    dot(pen, x, y, 1, ink);
  dot(pen, -4, -79, 2.6, ink);
  dot(pen, -4, -79, 1, paper);
  sweeps(pen, paper, [
    [[-21, -56], [-19, -76], [-6, -87], 1.8],
    [[-19, -44], [-17, -39], [-11, -36], 1],
  ]);
}
