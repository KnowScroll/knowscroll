import { blob, cuts, line, shape, type Spot } from '../pen/marks.js';
import type { Pen } from '../pen/pen.js';
import type { Tones } from '../pen/tones.js';
import { wardrobeOf, type Joints, type Wardrobe } from './person/index.js';

/** The two riders of older times: what they wear, what their horse wears and what they carry. */
export const HORSEMAN: Wardrobe = { ...wardrobeOf('centurion'), held: 'nothing', extras: [] };
export const KNIGHT: Wardrobe = { ...wardrobeOf('knight'), held: 'nothing', extras: [] };

/** A short cloak from the shoulders: it hangs while the horse stands and flies when it runs. */
export function shortCloak(pen: Pen, { shoulder }: Joints, tones: Tones, running: number, time: number): void {
  const [x, y] = shoulder;
  const wave = Math.sin(time * 9) * 2 * running;
  const end: Spot = [x - 9 - running * 12, y + 14 - running * 11 + wave];
  blob(
    pen,
    [
      [x + 2, y - 1],
      [x - 3, y - 1.6],
      [x - 7 - running * 7, y + 4 - running * 4 - wave * 0.5],
      [end[0] - 1.6, end[1]],
      [end[0] + 5, end[1] + 2.6 + running * 3],
      [x - 1, y + 9],
    ],
    tones.ink,
  );
  cuts(pen, tones.cut, [
    [x - 2, y + 2, 11, 0.45, 2.3 + running * 0.45],
    [x - 3, y + 4, 7, 0.35, 2 + running * 0.5],
  ]);
}

/** A horseman's spear: upright on parade, levelled in a charge. */
export function cavalrySpear(pen: Pen, { nearArm: { hand } }: Joints, tones: Tones, running: number): void {
  pen.save();
  pen.translate(...hand);
  pen.rotate(running * 1.42);
  line(
    pen,
    [
      [0, 13],
      [0, -22],
    ],
    tones.ink,
    1.1,
  );
  shape(
    pen,
    [
      [0, -28.6],
      [1.9, -23.6],
      [0, -20.8],
      [-1.9, -23.6],
    ],
    tones.ink,
    0,
  );
  cuts(pen, tones.paper, [[0, -27, 5, 0.35, Math.PI / 2]]);
  pen.restore();
}

/** A lance with a swallow-tailed pennon, levelled in a charge. */
export function lance(pen: Pen, { nearArm: { hand } }: Joints, tones: Tones, running: number): void {
  pen.save();
  pen.translate(...hand);
  pen.rotate(running * 1.36);
  line(
    pen,
    [
      [0, 16],
      [0, -30],
    ],
    tones.ink,
    1.6,
  );
  shape(
    pen,
    [
      [0, -36],
      [1.8, -31],
      [0, -29],
      [-1.8, -31],
    ],
    tones.ink,
    0,
  );
  const pennon: readonly Spot[] = [
    [-0.4, -29],
    [-12, -27.4],
    [-8, -24.6],
    [-12.6, -21.6],
    [-0.4, -22.4],
  ];
  shape(pen, pennon, tones.paper, 0.2);
  line(pen, [...pennon, pennon[0]!], tones.ink, 0.8);
  line(
    pen,
    [
      [-1, -25.6],
      [-7, -25.4],
    ],
    tones.ink,
    1.2,
  );
  pen.restore();
}

/** The cloth a knight's horse wears, down to its knees, pale with a dark hem and the arms of its rider. */
export function caparison(pen: Pen, tones: Tones, running: number, time: number): void {
  const swing = Math.sin(time * 8) * 1.6 * running;
  const cloth: readonly Spot[] = [
    [13, -44],
    [0, -40],
    [-15, -42],
    [-21, -37],
    [-25 - running * 4, -22 + swing],
    [-24 - running * 6, -13 + swing],
    [-14, -16],
    [-8, -11 - swing],
    [2, -15],
    [10, -11 + swing],
    [19, -18],
    [23, -33],
    [27, -43],
  ];
  shape(pen, cloth, tones.paper, 0.2);
  line(pen, [...cloth, cloth[0]!], tones.ink, 1);
  line(
    pen,
    cloth.slice(4, 11).map(([x, y]) => [x, y - 3.4] as const),
    tones.ink,
    1.3,
  );
  for (const x of [-14, 12])
    shape(
      pen,
      [
        [x - 1.3, -34],
        [x + 1.3, -34],
        [x + 1.3, -31.3],
        [x + 4, -31.3],
        [x + 4, -28.7],
        [x + 1.3, -28.7],
        [x + 1.3, -23],
        [x - 1.3, -23],
        [x - 1.3, -28.7],
        [x - 4, -28.7],
        [x - 4, -31.3],
        [x - 1.3, -31.3],
      ],
      tones.ink,
      0,
    );
  cuts(pen, tones.mid, [
    [-19, -34, 18, 0.5, 1.9],
    [20, -36, 16, 0.5, 1.75],
    [3, -37, 18, 0.4, 1.6],
  ]);
}
