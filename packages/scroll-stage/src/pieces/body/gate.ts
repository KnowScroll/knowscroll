import { curve, cuts, type Gouge, type Spot } from '../../pen/marks.js';
import { mix, TAU } from '../../pen/numbers.js';
import type { Pen } from '../../pen/pen.js';
import { CREAM, INK } from '../../pen/tones.js';
import { bodyColour, cutColour } from '../rim.js';
import type { DrawPiece } from '../look.js';
import { inked } from '../nature/edge.js';

/** One half of the gate, the left one, as parts of the half width and half height; its inner face is at x 0. */
const HALF: readonly Spot[] = [
  [0, -0.14],
  [-0.1, -0.62],
  [-0.24, -0.97],
  [-0.66, -1],
  [-0.96, -0.62],
  [-0.84, 0],
  [-0.96, 0.62],
  [-0.66, 1],
  [-0.24, 0.97],
  [-0.1, 0.62],
  [0, 0.14],
];

interface Lobe {
  /** -1 the left half, 1 the right, which is its mirror. */
  readonly side: -1 | 1;
  /** How far it stands away from the middle. */
  readonly apart: number;
}

function lobe(pen: Pen, { side, apart }: Lobe, width: number, height: number, thread: boolean): void {
  const halfWide = width / 2 - 2 - apart * 0.35;
  const halfHigh = height / 2 - 2;
  const spots = HALF.map(([x, y]): Spot => [-side * x * (halfWide - apart * 0.65) + side * apart, y * halfHigh]);
  curve(pen, spots);
  inked(pen, 2.4);
  pen.fill(bodyColour(thread));
  // The coils the half is wound from: short slanting cuts down its length.
  const turns: Gouge[] = [];
  const count = Math.max(3, Math.round(height / 8));
  const wide = (halfWide - apart * 0.65) * 0.5;
  for (let turn = 0; turn < count; turn += 1) {
    const y = -halfHigh * 0.68 + (turn / (count - 1)) * halfHigh * 1.36;
    const x = side * (apart + (halfWide - apart * 0.65) * 0.56);
    turns.push([x - wide / 2, y + 1.6, Math.hypot(wide, 3.4), 0.9, -Math.atan2(3.4, wide)]);
  }
  cuts(pen, cutColour(thread), turns);
}

/** A gate in the wall: two halves that fill a pore. Open, they stand apart and a way leads through. */
export const drawGate: DrawPiece = (pen, { width, height, time, is, thread }) => {
  const open = is('open');
  const apart = mix(0, width * 0.22, open);
  if (open > 0.02) {
    // The way through hides the wall behind it.
    pen.beginPath();
    pen.rect(-apart - 1, -height * 0.34, apart * 2 + 2, height * 0.68);
    pen.fill(CREAM);
    pen.save();
    pen.fade(open);
    for (let step = 0; step < 3; step += 1) {
      const fall = (((time * 0.5 + step / 3) % 1) + 1) % 1;
      pen.beginPath();
      pen.arc(0, mix(-height * 0.3, height * 0.3, fall), 1.5, 0, TAU);
      pen.fill(INK);
    }
    pen.restore();
  }
  lobe(pen, { side: -1, apart }, width, height, thread);
  lobe(pen, { side: 1, apart }, width, height, thread);
};
