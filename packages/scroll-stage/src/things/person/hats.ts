import { blob, box, cuts, dot, line, shape } from '../../pen/marks.js';
import type { Pen } from '../../pen/pen.js';
import type { Tones } from '../../pen/tones.js';
import { ARMOUR_HATS } from './armour-hats.js';
import { PERIOD_HATS } from './period-hats.js';
import { SERVICE_HATS } from './service-hats.js';
import type { Hat } from './wardrobe.js';

/** A pale thing with a black edge, so that it still has a shape before a pale sky. */
function paleDot(pen: Pen, x: number, y: number, radius: number, tones: Tones): void {
  dot(pen, x, y, radius + 0.55, tones.ink);
  dot(pen, x, y, radius, tones.paper);
}

type DrawHat = (pen: Pen, tones: Tones) => void;

/** Every hat, drawn round the middle of a head 7 high that faces right. */
const HATS: Readonly<Record<Exclude<Hat, 'none'>, DrawHat>> = {
  ...SERVICE_HATS,
  ...ARMOUR_HATS,
  ...PERIOD_HATS,
  felt: (pen, { ink, cut }) => {
    blob(
      pen,
      [
        [-3.4, -1.8],
        [-3, -5.4],
        [-0.6, -5.3],
        [1.8, -6.2],
        [3.3, -5.1],
        [3.7, -2.4],
      ],
      ink,
    );
    shape(
      pen,
      [
        [-5.8, -1.2],
        [-4.6, -2.8],
        [5, -3.4],
        [6.6, -2],
        [0, -2],
      ],
      ink,
      0,
    );
    cuts(pen, cut, [
      [-3.1, -3.1, 6.6, 0.45, -0.07],
      [-1.8, -4.7, 2.4, 0.25, 0.3],
    ]);
  },
  top: (pen, { ink, cut }) => {
    shape(
      pen,
      [
        [-3, -2.4],
        [-3.7, -10.8],
        [4, -11],
        [3.4, -2.6],
      ],
      ink,
      0.1,
    );
    box(pen, -5.8, -3.3, 12, 1.6, ink, 0.1);
    cuts(pen, cut, [
      [-3, -4.6, 6.4, 0.6, -0.02],
      [2.5, -9.8, 4.6, 0.35, 1.62],
    ]);
  },
  cap: (pen, { ink, cut }) => {
    blob(
      pen,
      [
        [-4, -0.8],
        [-3.8, -3.8],
        [-0.6, -5.3],
        [3, -4.5],
        [6.2, -2.3],
        [3.2, -2],
        [-1, -2.2],
      ],
      ink,
    );
    cuts(pen, cut, [
      [-2.6, -3.9, 4.6, 0.3, 0.05],
      [2.8, -2.6, 3.2, 0.3, 0.1],
    ]);
  },
  chef: (pen, tones) => {
    paleDot(pen, -2.7, -7.8, 2.4, tones);
    paleDot(pen, 3, -7.8, 2.4, tones);
    paleDot(pen, 0.2, -9.3, 2.7, tones);
    box(pen, -3.6, -7.3, 7.4, 5.3, tones.ink, 0);
    box(pen, -3, -7.4, 6.2, 4.8, tones.paper, 0);
    cuts(pen, tones.mid, [
      [-1.2, -7, 4, 0.3, Math.PI / 2],
      [1.2, -7, 4, 0.3, Math.PI / 2],
    ]);
  },
  straw: (pen, { ink, cut }) => {
    blob(
      pen,
      [
        [-3.4, -2],
        [-2.7, -5.5],
        [0.6, -6.2],
        [3.3, -4.9],
        [3.8, -2],
      ],
      ink,
    );
    shape(
      pen,
      [
        [-7.6, -0.8],
        [-3, -3],
        [3.6, -3.2],
        [8, -1.4],
        [2, -1.6],
      ],
      ink,
      0.5,
      4,
    );
    cuts(pen, cut, [
      [-6.4, -1.3, 4, 0.3, -0.35],
      [2.6, -2.5, 4.4, 0.3, 0.3],
      [-2.4, -4.8, 3, 0.3, -0.4],
      [0.4, -5.2, 3, 0.3, 0.35],
      [-3, -3.2, 6.4, 0.45],
    ]);
  },
  wide: (pen, { ink, cut }) => {
    blob(
      pen,
      [
        [-3.2, -2.4],
        [-2.6, -6.6],
        [1, -7.2],
        [3.4, -2.6],
      ],
      ink,
    );
    shape(
      pen,
      [
        [-7.8, 0.4],
        [-4.4, -2.6],
        [4.6, -3.2],
        [8.4, -1.2],
        [2.6, -1.8],
        [-2, -1.6],
      ],
      ink,
      0.15,
    );
    cuts(pen, cut, [
      [-2.8, -3.5, 5.8, 0.45],
      [-6, -0.8, 4, 0.3, -0.5],
    ]);
  },
  scarf: (pen, { ink, cut }) => {
    blob(
      pen,
      [
        [-5, 2.6],
        [-4.4, -2.8],
        [-0.8, -5],
        [2.8, -3.9],
        [4, -1.8],
        [1.2, -2.2],
        [-0.4, 0.6],
        [1.8, 4],
        [-2.2, 3.6],
      ],
      ink,
    );
    line(
      pen,
      [
        [1, 3.6],
        [2.6, 5.8],
      ],
      ink,
      1.1,
    );
    cuts(pen, cut, [
      [-3.6, -2, 5.6, 0.4, -0.5],
      [-3.6, 0, 3, 0.3, 1.1],
    ]);
  },
  plumed: (pen, { ink, cut }) => {
    blob(
      pen,
      [
        [0, -5.4],
        [-3.4, -8],
        [-7.6, -7.4],
        [-9.8, -4.2],
        [-9.2, -1.4],
        [-6.6, -3.8],
        [-3, -4],
      ],
      ink,
    );
    // The plume lies back over the brim: standing up, it looks like an ear.
    cuts(pen, cut, [
      [-6.8, -6.4, 4.6, 0.3, -0.12],
      [-8.8, -4.4, 2.6, 0.3, -1],
    ]);
    blob(
      pen,
      [
        [-2.8, -2.6],
        [-2.2, -5.6],
        [1.2, -6.2],
        [3.2, -3.2],
      ],
      ink,
    );
    shape(
      pen,
      [
        [-6.2, -1],
        [-2.6, -3.6],
        [4.4, -4],
        [7.4, -2.8],
        [2, -2.2],
      ],
      ink,
      0.1,
    );
    cuts(pen, cut, [[-2.4, -3.9, 5.2, 0.4, -0.06]]);
  },
};

export function drawHat(pen: Pen, hat: Hat, tones: Tones): void {
  if (hat !== 'none') HATS[hat](pen, tones);
}
