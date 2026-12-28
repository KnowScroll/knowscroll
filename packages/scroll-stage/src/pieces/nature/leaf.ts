import { curve, type Spot } from '../../pen/marks.js';
import { chance, mix } from '../../pen/numbers.js';
import type { Pen } from '../../pen/pen.js';
import { INK, PAPER, WARM, WATER, YELLOW, YELLOW_RGB } from '../../pen/tones.js';
import type { DrawPiece, PieceLook } from '../look.js';
import { inked } from './edge.js';

/** The upper edge from the stalk to the tip, in parts of the length (x) and of the half height (y). */
const EDGE: readonly Spot[] = [
  [-0.36, 0],
  [-0.3, -0.5],
  [-0.2, -0.56],
  [-0.14, -0.86],
  [-0.02, -0.82],
  [0.06, -0.98],
  [0.16, -0.82],
  [0.26, -0.78],
  [0.31, -0.55],
  [0.4, -0.36],
  [0.5, 0],
];

/** Where the midrib lies at x: straight while the leaf is fresh, sagging when it wilts. */
function rib(x: number, width: number, height: number, wilted: number): number {
  const share = x / width + 0.5;
  return wilted * height * (0.34 * share * share - 0.1);
}

/** The outline of the blade; wilted, its edges shrivel and curl towards the rib. */
function blade({ width, height, seed, is }: PieceLook): Spot[] {
  const wilted = is('wilted');
  const half = height / 2 - 2;
  const edge = (side: -1 | 1): Spot[] =>
    EDGE.map(([x, y], index): Spot => {
      const shrivel = 1 - wilted * (0.3 + chance(index * 2 + seed + side) * 0.4);
      const px = x * width;
      return [px, rib(px, width, height, wilted) + side * -y * half * shrivel * (1 - wilted * 0.12)];
    });
  return [...edge(-1), ...edge(1).reverse().slice(1, -1)];
}

function veins(pen: Pen, { width, height, thread, is }: PieceLook): void {
  const wilted = is('wilted');
  const half = height / 2;
  const at = (share: number): number => mix(-0.36, 0.45, share) * width;
  pen.beginPath();
  for (let step = 0; step <= 10; step += 1) {
    const x = at(step / 10);
    const y = rib(x, width, height, wilted);
    if (step === 0) pen.moveTo(x, y);
    else pen.lineTo(x, y);
  }
  for (const [share, reach] of [
    [0.12, 0.5],
    [0.3, 0.68],
    [0.5, 0.66],
    [0.68, 0.5],
  ] as const) {
    const x = at(share);
    const y = rib(x, width, height, wilted);
    for (const side of [-1, 1]) {
      pen.moveTo(x, y);
      pen.quadraticCurveTo(
        x + width * 0.09,
        y + side * half * reach * 0.4,
        x + width * 0.14,
        y + side * half * reach * (1 - wilted * 0.45),
      );
    }
  }
  pen.stroke(thread ? INK : PAPER, 1.5);
}

/** A leaf on its stalk. Wilted, it sags, shrivels, browns and is holed. */
export const drawLeaf: DrawPiece = (pen, look) => {
  const { width, height, time, seed, thread } = look;
  const wilted = look.is('wilted');
  pen.save();
  pen.rotate(Math.sin(time * 0.8 + seed) * 0.02);
  if (thread) pen.glow(0, 0, width * 0.55, YELLOW_RGB, 0.35);
  curve(
    pen,
    [
      [-width / 2 + 2, rib(-width / 2, width, height, wilted) + height * 0.12],
      [-width * 0.43, rib(-width * 0.43, width, height, wilted) + height * 0.03],
      [-width * 0.34, rib(-width * 0.34, width, height, wilted)],
    ],
    false,
  );
  inked(pen, Math.max(2.4, height * 0.035));
  const spots = blade(look);
  curve(pen, spots);
  inked(pen, 2.4);
  pen.fill(thread ? YELLOW : WATER);
  if (!thread && wilted > 0.01) {
    pen.save();
    pen.fade(wilted);
    curve(pen, spots);
    pen.fill(WARM[1]);
    pen.restore();
  }
  veins(pen, look);
  if (wilted > 0.3) {
    for (const [x, y, size] of [
      [-0.08, -0.14, 0.05],
      [0.18, 0.2, 0.038],
      [0.02, 0.24, 0.028],
    ] as const) {
      const cy = rib(x * width, width, height, wilted) + y * height * 0.6;
      const reach = size * width * (wilted - 0.3);
      curve(pen, [
        [x * width - reach, cy],
        [x * width, cy - reach * 0.8],
        [x * width + reach * 1.2, cy + reach * 0.2],
        [x * width - reach * 0.2, cy + reach * 0.9],
      ]);
      pen.fill(INK);
    }
  }
  pen.restore();
};
