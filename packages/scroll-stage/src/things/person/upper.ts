import { blob, box, cuts, line, type Spot } from '../../pen/marks.js';
import type { Pen } from '../../pen/pen.js';
import type { Tones } from '../../pen/tones.js';
import { COAT_DETAILS, PALE_COATS } from './coats.js';
import { backpack } from './shields.js';
import { crossbelts, webbing } from './kit-worn.js';
import type { Coat, Wardrobe } from './wardrobe.js';

/** The trunk, in its own frame: forward is x, the hip is 0 and the shoulders are 12 above it. */
const MAN: readonly Spot[] = [
  [-3.3, 1.2],
  [-3.7, -4],
  [-4.4, -8.6],
  [-3.5, -12],
  [-1.2, -13.3],
  [1.6, -12.8],
  [3.9, -10.4],
  [4.4, -7],
  [3.4, -2.6],
  [3.5, 1.2],
];
const WOMAN: readonly Spot[] = [
  [-2.6, 0.6],
  [-2.4, -4],
  [-3.7, -8.8],
  [-3, -11.8],
  [-1, -13],
  [1.4, -12.6],
  [3.2, -10.6],
  [4.3, -8],
  [2.1, -4],
  [2.6, 0.6],
];
/** Broad across the shoulders, so that a king is not taken for a queen. */
const KING: readonly Spot[] = [
  [-4, 1.2],
  [-4.8, -4],
  [-6.4, -9],
  [-5.6, -12.4],
  [-2, -13.8],
  [2.6, -13.4],
  [5.8, -11],
  [6, -7.4],
  [4.2, -2.6],
  [4, 1.2],
];
const WOMEN: ReadonlySet<Coat> = new Set([
  'dress',
  'girl-dress',
  'bustle',
  'crinoline',
  'gown',
  'jumper',
  'bodice',
  'kirtle',
]);

/** The trunk and everything that is on it. The pen is already at the hip and turned as the spine is. */
export function drawTrunk(pen: Pen, wardrobe: Wardrobe, tones: Tones): void {
  const body = wardrobe.coat === 'royal' ? KING : WOMEN.has(wardrobe.coat) ? WOMAN : MAN;
  const pale = PALE_COATS.has(wardrobe.coat);
  blob(pen, body, pale ? tones.paper : tones.ink);
  if (pale) pen.stroke(tones.ink, 0.9);
  COAT_DETAILS[wardrobe.coat](pen, tones);
  const has = (extra: Wardrobe['extras'][number]): boolean => wardrobe.extras.includes(extra);
  if (has('backpack')) backpack(pen, tones);
  if (has('crossbelts')) crossbelts(pen, tones);
  if (has('webbing')) webbing(pen, tones);
  if (has('braces'))
    line(
      pen,
      [
        [1.4, -12.2],
        [2.4, -8],
        [1.6, -0.4],
      ],
      tones.cut,
      0.55,
    );
  if (has('shawl')) {
    blob(
      pen,
      [
        [-5.2, -10.6],
        [-1.4, -13.8],
        [2.8, -11.8],
        [4.4, -8],
        [-0.6, -4],
        [-3.8, -6.4],
      ],
      tones.ink,
    );
    line(
      pen,
      [
        [-4.6, -8],
        [-0.8, -4.8],
        [4, -8.4],
      ],
      tones.cut,
      0.6,
      [0.9, 1.1],
    );
  }
  if (has('satchel')) {
    line(
      pen,
      [
        [1.6, -12],
        [-4, -1],
      ],
      tones.cut,
      0.9,
    );
    box(pen, -7.4, -2.4, 5.4, 5, tones.ink, 0.2);
    cuts(pen, tones.cut, [[-7, -0.4, 4.6, 0.45, 0.04]]);
  }
  if (has('epaulettes')) {
    line(
      pen,
      [
        [-2.6, -11.6],
        [1, -12],
      ],
      tones.paper,
      1.2,
    );
    for (const x of [-2.4, -1.2, 0, 1])
      line(
        pen,
        [
          [x, -11.4],
          [x - 0.2, -9.8],
        ],
        tones.paper,
        0.5,
      );
  }
}
