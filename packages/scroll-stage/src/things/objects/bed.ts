import { blob, box, cuts, dot, line, shape, type Spot } from '../../pen/marks.js';
import { mix, ramp } from '../../pen/numbers.js';
import type { Pen } from '../../pen/pen.js';
import { INK, PAPER, type Tones, WARM } from '../../pen/tones.js';
import { sweeps } from '../carve.js';
import { cord } from '../kit.js';
import type { DrawThing } from '../look.js';
import { turnedLeg } from './wood.js';

/** The wooden bed: a tall headboard at the left, a low footboard, the rail between. */
function drawFrame(pen: Pen, tones: Tones): void {
  const { ink, cut } = tones;
  shape(
    pen,
    [
      [-66, -6],
      [-66, -50],
      [-62, -56],
      [-56, -58],
      [-51, -53],
      [-50, -6],
    ],
    ink,
    0.3,
  );
  shape(
    pen,
    [
      [52, -6],
      [52, -34],
      [58, -38],
      [65, -35],
      [66, -6],
    ],
    ink,
    0.3,
  );
  shape(
    pen,
    [
      [-52, -20],
      [54, -20],
      [54, -11],
      [-52, -11],
    ],
    ink,
    0.3,
  );
  for (const [x, top] of [
    [-67, -56],
    [-50, -54],
    [52, -38],
    [66, -36],
  ] as const) {
    turnedLeg(pen, x, top, 5.4, tones);
    dot(pen, x, top - 2.4, 3, ink);
  }
  cuts(pen, cut, [
    [-61.6, -12, 36, 0.5, -1.57],
    [-56.4, -14, 34, 0.45, -1.57],
    [57, -10, 22, 0.45, -1.57],
    [61.4, -12, 18, 0.4, -1.57],
    [-46, -14, 44, 0.45],
    [6, -16.4, 40, 0.45],
  ]);
}

/** A cloth shape that goes from how it lies on a made bed to how it lies on one just slept in. */
function rumple(pen: Pen, made: readonly Spot[], unmade: readonly Spot[], share: number, colour: string): void {
  const spots: readonly Spot[] = made.map(([x, y], index) => {
    const [toX, toY] = unmade[index]!;
    return [mix(x, toX, share), mix(y, toY, share)];
  });
  blob(pen, spots, colour);
  cord(pen, spots, INK, 0.9, true);
}

/** Made, the blanket lies flat and tucked with the sheet turned down; unmade, it is thrown back in folds. */
export const bed: DrawThing = (pen, look) => {
  const { tones } = look;
  const unmade = ramp(0, 1, look.is('unmade'));
  drawFrame(pen, tones);
  // The mattress.
  box(pen, -50, -27, 102, 8, PAPER, 0.4);
  line(
    pen,
    [
      [-50, -19],
      [52, -19],
    ],
    INK,
    1,
  );
  for (let x = -44; x < 50; x += 7) dot(pen, x, -22, 0.55, WARM[1]);
  // The pillow: plumped, or dented and askew.
  rumple(
    pen,
    [
      [-49, -27],
      [-47, -37],
      [-36, -38],
      [-27, -35],
      [-24, -27],
      [-36, -26],
    ],
    [
      [-50, -27],
      [-46, -34],
      [-39, -30.6],
      [-29, -39],
      [-23, -29],
      [-37, -26],
    ],
    unmade,
    PAPER,
  );
  cuts(pen, WARM[1], [[-44, -31, 14, 0.7, 0.06]]);
  // The blanket.
  rumple(
    pen,
    [
      [-22, -27],
      [-20, -32],
      [6, -33],
      [30, -32.6],
      [50, -32],
      [54, -24],
      [53, -12],
      [36, -13],
      [6, -14],
      [-22, -21],
    ],
    [
      [-2, -25],
      [6, -44],
      [17, -31],
      [28, -43],
      [44, -33],
      [56, -24],
      [58, -2],
      [38, -8],
      [22, -1],
      [0, -20],
    ],
    unmade,
    tones.ink,
  );
  sweeps(pen, tones.cut, [
    [[-16, mix(-29, -23, unmade)], [8, mix(-28.6, -36, unmade)], [20, mix(-29, -22, unmade)], 1],
    [[24, mix(-22, -37, unmade)], [36, mix(-23, -26, unmade)], [48, mix(-27, -28, unmade)], 1.1],
    [[30, mix(-17, -20, unmade)], [40, mix(-16, -8, unmade)], [50, mix(-18, -6, unmade)], 0.8],
    [[2, mix(-18, -30, unmade)], [8, mix(-18, -18, unmade)], [16, mix(-17, -6, unmade)], 0.8],
  ]);
  // The sheet turned down over the blanket's head when made; dragged out from under it when not.
  rumple(
    pen,
    [
      [-23, -27],
      [-22, -33],
      [-13, -33.6],
      [-9, -32.6],
      [-11, -22],
      [-22, -21],
    ],
    [
      [-21, -27],
      [-9, -31],
      [4, -46],
      [10, -38],
      [2, -16],
      [-12, -26],
    ],
    unmade,
    PAPER,
  );
  cuts(pen, WARM[1], [[mix(-17, -8, unmade), mix(-31, -30, unmade), 9, 0.7, mix(1.5, -0.9, unmade)]]);
};
