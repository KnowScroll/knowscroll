import type { Support } from '@knowscroll/scroll-model/stage';
import { blob, box, bricks, cuts, limb, shape } from '../pen/marks.js';
import type { Pen } from '../pen/pen.js';
import { INK, WARM } from '../pen/tones.js';

type Drawer = (pen: Pen, support: Support, left: number) => void;

const table: Drawer = (pen, { width, height }, left) => {
  box(pen, left, -height, width, 6, INK, 0.4);
  limb(pen, [left + 12, -height + 4], [left + 9, 2], 5.5, 4, INK);
  limb(pen, [left + width - 12, -height + 4], [left + width - 9, 2], 5.5, 4, INK);
  box(pen, left + 11, -height + 5, width - 22, 6, INK, 0.3);
  cuts(pen, WARM[2], [
    [left + 8, -height + 2.4, width * 0.3, 0.6],
    [left + width * 0.5, -height + 3, width * 0.34, 0.6],
    [left + 24, -height + 8.4, width * 0.4, 0.5],
  ]);
};
const quay: Drawer = (pen, { width, height }, left) => {
  box(pen, left, -height, width, height + 4, INK, 0.5);
  const stones = { x: left + 4, y: -height + 5, width: width - 8, height: height - 4 };
  bricks(pen, stones, WARM[2], Math.round(width / 5), 3);
};
const bank: Drawer = (pen, { x, width, height }, left) =>
  blob(
    pen,
    [
      [left - 14, 4],
      [left + 8, -height + 2],
      [x, -height - 1],
      [left + width - 8, -height + 2],
      [left + width + 14, 4],
    ],
    INK,
  );
const rock: Drawer = (pen, { x, width, height }, left) => {
  shape(
    pen,
    [
      [left - 16, 5],
      [left - 4, -height * 0.5],
      [left + 8, -height],
      [left + width - 8, -height],
      [left + width + 6, -height * 0.45],
      [left + width + 18, 5],
    ],
    INK,
    1.4,
    5,
  );
  cuts(pen, WARM[2], [
    [left + 10, -height + 6, width * 0.24, 0.9, 0.3],
    [x, -height + 9, width * 0.3, 0.9, 0.12],
    [left + 2, -height * 0.4, width * 0.2, 0.8, 0.5],
  ]);
};
/** An open hand from the side, large. The thing lies on its palm. */
const palm: Drawer = (pen, { x, height }) => {
  pen.save();
  pen.translate(x, -height);
  blob(
    pen,
    [
      [-150, 118],
      [-112, 60],
      [-84, 22],
      [-46, 6],
      [-10, 3],
      [40, 1],
      [84, -7],
      [122, -18],
      [130, -10],
      [104, 6],
      [66, 22],
      [44, 40],
      [20, 56],
      [-20, 72],
      [-52, 92],
      [-70, 122],
    ],
    INK,
  );
  blob(
    pen,
    [
      [-70, 24],
      [-62, 2],
      [-46, -16],
      [-34, -19],
      [-30, -10],
      [-38, 4],
      [-40, 20],
    ],
    INK,
  );
  cuts(pen, WARM[2], [
    [-30, 14, 60, 0.9, -0.05],
    [38, 8, 64, 0.8, -0.2],
    [-96, 52, 44, 1, -0.75],
    [-60, 40, 60, 0.8, -0.2],
    [-120, 92, 40, 1, -0.9],
  ]);
  pen.restore();
};
const SUPPORTS: Readonly<Record<Support['kind'], Drawer>> = { table, quay, bank, rock, palm };

/** What things stand on when the ground will not do. */
export function drawSupport(pen: Pen, support: Support): void {
  pen.save();
  pen.fade(support.alpha);
  SUPPORTS[support.kind](pen, support, support.x - support.width / 2);
  pen.restore();
}
