import { blob, cuts, dot, ring, shape, type Spot } from '../../pen/marks.js';
import type { Pen } from '../../pen/pen.js';
import type { Tones } from '../../pen/tones.js';
import { drawHat } from './hats.js';
import { drawWig } from './wig.js';
import type { Wardrobe } from './wardrobe.js';

/** The profile: brow, nose, lip and chin. A head is a shape with a nose; it has no face drawn on it. */
const PROFILE: readonly Spot[] = [
  [-3.4, -0.2],
  [-2.8, -2.8],
  [0, -3.8],
  [2.6, -2.9],
  [3.3, -1],
  [4.7, 0.7],
  [3.3, 1.2],
  [3.3, 2],
  [2.5, 3.2],
  [0.4, 3.4],
  [-1.2, 2.2],
  [-2.8, 1.8],
];

function drawHairBehind(pen: Pen, { hair }: Wardrobe, { ink, cut }: Tones): void {
  if (hair === 'bun') {
    dot(pen, -3.7, -1.2, 2.1, ink);
    cuts(pen, cut, [[-5, -1.6, 2.8, 0.3, -0.5]]);
  }
  if (hair === 'ponytail') {
    blob(
      pen,
      [
        [-2, -3.8],
        [-5.4, -3.8],
        [-7.2, -0.8],
        [-6.8, 2.8],
        [-7.8, 6.2],
        [-4.8, 4],
        [-4.2, 0],
        [-2.8, -1.6],
      ],
      ink,
    );
    cuts(pen, cut, [
      [-5.6, -1.4, 4.6, 0.3, 1.75],
      [-4, -3.6, 1.8, 0.45, 2.3],
    ]);
  }
  if (hair === 'queue') {
    // Tied at the nape with a black ribbon, and a short tail down the collar.
    blob(
      pen,
      [
        [-2.4, -0.4],
        [-4.8, -0.6],
        [-6.4, 2.2],
        [-6.2, 6],
        [-7, 8.2],
        [-4.4, 6.6],
        [-4, 2.8],
        [-2.4, 1.8],
      ],
      ink,
    );
    dot(pen, -5.2, 1, 1.3, ink);
    cuts(pen, cut, [
      [-6.4, 0.2, 2.4, 0.4, 0.6],
      [-5.4, 3, 3.4, 0.3, 1.75],
    ]);
  }
  if (hair === 'long') {
    blob(
      pen,
      [
        [-1, -3.4],
        [-4, -1.6],
        [-4.6, 3],
        [-5.4, 6],
        [-2.4, 6.4],
        [-0.8, 3],
      ],
      ink,
    );
    cuts(pen, cut, [
      [-3.4, 0.4, 5, 0.3, 1.8],
      [-2.4, 1.4, 4, 0.25, 1.65],
    ]);
  }
  if (hair === 'plaits')
    for (const [x, y] of [
      [-3.4, 1.6],
      [-4.2, 3.8],
      [-4.8, 6],
      [-5.2, 7.9],
    ] as const) {
      dot(pen, x, y, y > 7 ? 0.8 : 1.35, ink);
      cuts(pen, cut, [[x - 0.8, y - 0.5, 1.7, 0.22, 0.5]]);
    }
}

function drawHairOver(pen: Pen, { hair }: Wardrobe, bare: boolean, tones: Tones): void {
  const { ink, cut, paper } = tones;
  if (hair === 'wig') {
    drawWig(pen, tones);
    return;
  }
  if (hair === 'bald') {
    cuts(pen, cut, [[-2, -2.6, 3.6, 0.45, -0.3]]);
    return;
  }
  if (hair === 'silver') {
    // Bald on top, with white hair round the back.
    cuts(pen, cut, [[-1.6, -2.8, 3.6, 0.45, -0.2]]);
    blob(
      pen,
      [
        [-1.6, -1.6],
        [-3.6, -2.4],
        [-4.4, -0.2],
        [-3.8, 1.8],
        [-2.4, 1.2],
      ],
      paper,
    );
    pen.stroke(ink, 0.5);
    cuts(pen, ink, [[-3.7, -0.8, 2.2, 0.22, 1.4]]);
    return;
  }
  if (hair === 'tonsure') {
    // A shaved crown, all pale, and round it a ring of hair that stands out from the skull: a monk even when small.
    blob(
      pen,
      [
        [-3.4, -1.8],
        [-2.8, -4.6],
        [0.1, -5.6],
        [2.7, -4.4],
        [3, -2.4],
        [0, -1.6],
      ],
      paper,
    );
    blob(
      pen,
      [
        [-4.8, -2.4],
        [-3, -2.8],
        [0, -1.9],
        [2.6, -2.9],
        [3.6, -2.2],
        [2, -0.9],
        [-0.4, -0.8],
        [-1.6, 1.4],
        [-4.4, 0.8],
      ],
      ink,
    );
    cuts(pen, cut, [
      [-3.8, -1.6, 2.8, 0.3, 0.22],
      [-3.6, -0.3, 2.4, 0.25, 0.3],
    ]);
    return;
  }
  // Hair covers the skull from the brow round to the nape.
  blob(
    pen,
    [
      [-3.7, 0.8],
      [-3.3, -2.8],
      [-0.2, -4.4],
      [2.8, -3.6],
      [3.2, -2.2],
      [0.4, -2.2],
      [-1.4, 0.2],
    ],
    ink,
  );
  if (hair === 'tousled') {
    blob(
      pen,
      [
        [-1.6, -3.6],
        [0.6, -5.6],
        [2.2, -4.2],
        [4.4, -4.6],
        [3, -2.4],
      ],
      ink,
    );
    cuts(pen, cut, [[0.2, -4.6, 2.4, 0.3, 0.5]]);
  }
  if (bare)
    cuts(pen, cut, [
      [-2.6, -1.8, 4.4, 0.3, -0.62],
      [-1, -3.3, 3.2, 0.25, -0.05],
    ]);
}

/** A king's: square, down to the chest and out past the nose. */
const FULL_BEARD: readonly Spot[] = [
  [-2, 0.2],
  [1.6, 1.8],
  [5, 1.4],
  [6.4, 3.6],
  [6.2, 7.4],
  [4.4, 10.6],
  [1.4, 10.2],
  [-1.6, 7],
  [-2.8, 3],
];

function drawBeard(pen: Pen, beard: Exclude<Wardrobe['beard'], 'none'>, { ink, cut, paper }: Tones): void {
  if (beard === 'full') {
    blob(pen, FULL_BEARD, ink);
    cuts(pen, cut, [
      [-0.6, 2.8, 5.4, 0.3, 1.2],
      [2.4, 3.6, 5.6, 0.3, 1.4],
      [4.6, 3.6, 4.6, 0.3, 1.55],
      [1.4, 2, 3.6, 0.3, 0.05],
    ]);
    return;
  }
  blob(
    pen,
    [
      [-0.6, 1],
      [2.6, 2.2],
      [4.2, 2],
      [4.6, 4.2],
      [3.8, 6.8],
      [2.6, 8.6],
      [1.6, 6.4],
      [-0.6, 4.4],
    ],
    beard === 'white' ? paper : ink,
  );
  if (beard === 'white') {
    // White hair needs a black edge to hold its shape, and black strands to be hair.
    pen.stroke(ink, 0.7);
    cuts(pen, ink, [
      [1, 2.8, 3.8, 0.28, 1.15],
      [2.6, 3.4, 3.6, 0.28, 1.35],
      [0, 3, 2.4, 0.22, 1.05],
    ]);
  } else
    cuts(pen, cut, [
      [2.6, 2.8, 3.8, 0.3, 1.45],
      [1.2, 3, 2.6, 0.25, 1.15],
    ]);
}

/** Where the hat is: on the head, or on its way somewhere else. */
export interface HatPlace {
  readonly at: Spot;
  readonly turn: number;
  /** It has left the head, so the hair shows. */
  readonly off: boolean;
}

export interface Head {
  readonly at: Spot;
  /** Radians clockwise. */
  readonly turn: number;
  readonly wardrobe: Wardrobe;
  readonly tones: Tones;
  readonly hat: HatPlace;
}

export function drawHead(pen: Pen, { at, turn, wardrobe, tones, hat }: Head): void {
  pen.save();
  pen.translate(at[0], at[1]);
  pen.rotate(turn);
  pen.scale(wardrobe.head);
  drawHairBehind(pen, wardrobe, tones);
  blob(pen, PROFILE, tones.ink);
  drawHairOver(pen, wardrobe, hat.off || wardrobe.hat === 'none', tones);
  // The ear, and the line of the jaw.
  if (wardrobe.hat !== 'scarf') cuts(pen, tones.cut, [[-0.9, -0.8, 1.9, 0.45, 1.9]]);
  cuts(pen, tones.cut, [[0, 2.3, 2.6, 0.22, -0.25]]);
  if (wardrobe.beard !== 'none') {
    // A beard hangs: with the head tipped back it falls towards the chest and does not stick up like a hat.
    pen.save();
    pen.translate(1.4, 1.8);
    pen.rotate(Math.max(0, -turn) * 0.8);
    pen.translate(-1.4, -1.8);
    drawBeard(pen, wardrobe.beard, tones);
    pen.restore();
  }
  if (wardrobe.extras.includes('mask')) {
    shape(
      pen,
      [
        [-2, -1.8],
        [3.8, -1.9],
        [3.8, 0],
        [-2, -0.3],
      ],
      tones.ink,
      0,
    );
    cuts(pen, tones.paper, [[1.2, -1, 1.8, 0.45]]);
  }
  if (wardrobe.extras.includes('glasses')) {
    ring(pen, 2.7, -0.4, 1.25, 0.5, tones.paper);
    cuts(pen, tones.paper, [[-0.6, -0.8, 2.2, 0.25, 0.1]]);
  }
  pen.restore();
}

export function drawWornHat(pen: Pen, wardrobe: Wardrobe, { at, turn }: HatPlace, tones: Tones): void {
  pen.save();
  pen.translate(at[0], at[1]);
  pen.rotate(turn);
  pen.scale(wardrobe.head);
  drawHat(pen, wardrobe.hat, tones);
  pen.restore();
}
