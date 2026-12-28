import { cuts, dot, line, shape, smoke } from '../../pen/marks.js';
import { clamp } from '../../pen/numbers.js';
import type { Pen } from '../../pen/pen.js';
import { INK, type Tones, WARM } from '../../pen/tones.js';
import { faded, turned } from '../kit.js';
import type { Look } from '../look.js';
import { drawWheel } from '../wheel.js';
import { report, shot } from './muzzle.js';

/** The barrel, its breech at 0,0: reinforcing rings, a swelling muzzle and the knob behind. */
function cannonBarrel(pen: Pen, { ink, cut }: Tones): void {
  dot(pen, -5, 0, 3.6, ink);
  shape(
    pen,
    [
      [-2, -10],
      [16, -9.4],
      [52, -6],
      [53, -8],
      [60, -8],
      [60, 8],
      [53, 8],
      [52, 6],
      [16, 9.4],
      [-2, 10],
    ],
    ink,
    0.15,
  );
  for (const [x, half] of [
    [0, 10],
    [14, 9.6],
    [34, 7.8],
    [53, 8],
  ] as const)
    line(
      pen,
      [
        [x, -half],
        [x, half],
      ],
      cut,
      0.8,
    );
  cuts(pen, cut, [
    [3, -6.6, 28, 0.9, 0.04],
    [36, -4.4, 15, 0.7, 0.05],
    [6, 6, 20, 0.45, -0.05],
  ]);
  dot(pen, 60, 0, 2.6, INK);
}

/** A field gun: a great wheel, the trail resting on the ground behind, the barrel laid a little high. */
export function cannon(pen: Pen, look: Look, firing: number): void {
  const { tones } = look;
  const age = shot(look);
  const kick = firing * clamp(1 - age * 3) * (age < 0.05 ? 0.4 : 1);
  pen.save();
  pen.translate(-kick * 7, 0);
  // The far wheel, then the trail, the barrel and the near wheel.
  dot(pen, -5, -23, 19, WARM[2]);
  dot(pen, -5, -23, 15.6, tones.cut);
  shape(
    pen,
    [
      [-2, -28],
      [8, -26],
      [-20, -12],
      [-50, -1],
      [-62, -0.4],
      [-60, -5],
      [-46, -7],
    ],
    tones.ink,
    0.3,
  );
  cuts(pen, tones.cut, [[-48, -4.4, 40, 0.55, -0.42]]);
  turned(pen, -10, -34, -0.09 - kick * 0.03, () => cannonBarrel(pen, tones));
  shape(
    pen,
    [
      [-14, -28],
      [6, -28],
      [3, -18],
      [-9, -18],
    ],
    tones.ink,
    0.3,
  );
  drawWheel(pen, { x: -5, y: -21, radius: 21, turn: -kick * 0.3, spokes: 12 }, tones);
  pen.restore();
  // Shot stacked beside the trail.
  for (const [x, y] of [
    [-38, -4],
    [-30, -4],
    [-34, -10.6],
  ] as const) {
    dot(pen, x, y, 4, tones.ink);
    dot(pen, x - 1.2, y - 1.4, 0.8, tones.cut);
  }
  const muzzle = [49 - kick * 7, -39.6] as const;
  faded(pen, firing, () => {
    smoke(
      pen,
      { x: muzzle[0] + 6, y: muzzle[1], puffs: 6, size: 6, rise: 14, wind: 4, seed: 7, speed: 0.4 },
      look.time,
      WARM[1],
      0.9,
    );
    report(pen, muzzle, age, 0.66, tones.ink);
  });
}
