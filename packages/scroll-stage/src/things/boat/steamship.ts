import { box, cuts, dot, outline, smoke } from '../../pen/marks.js';
import type { Pen } from '../../pen/pen.js';
import { CREAM, WARM } from '../../pen/tones.js';
import { segment } from '../segment.js';
import { paintName } from './name.js';
import { flagstaff, type Ship, type Voyage } from './ship.js';

/** A mast with a derrick on each side that lifts cargo out of the hold beneath. It leans when she is wrecked. */
function mast(pen: Pen, x: number, lean: number, colour: string): void {
  pen.save();
  pen.translate(x, -20);
  pen.rotate(lean);
  segment(pen, [0, 0], [0, -46], colour, 2);
  segment(pen, [0, -8], [-15, -25], colour, 1.3);
  segment(pen, [0, -8], [15, -25], colour, 1.3);
  segment(pen, [0, -42], [-15, -25], colour, 0.5);
  segment(pen, [0, -42], [15, -25], colour, 0.5);
  pen.restore();
}

/** The bridge and the cabins stand amidships, with one straight funnel behind them. */
function house(pen: Pen, { look, wreck }: Voyage): void {
  const { ink, cut, paper } = look.tones;
  pen.save();
  pen.translate(-7, -34);
  pen.rotate(wreck * 0.7);
  box(pen, -5.5, -34, 11, 36, ink);
  box(pen, -5.5, -27, 11, 6, paper);
  cuts(pen, cut, [[-3, -18, 14, 0.8, 1.57]]);
  pen.restore();
  box(pen, -20, -31, 38, 12, ink);
  box(pen, 3, -41, 15, 11, ink);
  box(pen, 0, -43, 21, 2.6, ink);
  for (let index = 0; index < 3; index += 1) box(pen, 5 + index * 4.2, -39, 2.8, 3.8, CREAM, 0.1);
  for (let index = 0; index < 6; index += 1) box(pen, -16.5 + index * 5.6, -28, 2.8, 3.6, CREAM, 0.1);
}

function hull(pen: Pen, { look }: Voyage): void {
  const { ink, cut, mid, paper } = look.tones;
  pen.sprite(
    `boat steamship hull ${look.sign} ${ink}`,
    { left: -74, top: -36, width: 148, height: 40 },
    look.detail,
    (sheet) => {
      // High at the bow and at the stern, low where the cargo goes in. The stern hangs over the screw.
      outline(
        sheet,
        [
          [-70, -27],
          [-50, -26],
          [-48, -20],
          [46, -20],
          [48, -28],
          [69, -30],
          [66, 0],
          [-56, 0],
          [-58, -8],
          [-68, -16],
        ],
        0.2,
        6,
      );
      sheet.fill(ink);
      cuts(sheet, cut, [
        [-67, -23.6, 18, 0.8, 0.02],
        [-47, -17.4, 94, 0.8, 0],
        [49, -25.4, 18, 0.8, -0.06],
      ]);
      cuts(sheet, mid, [
        [-55, -5, 119, 1.3, 0],
        [-52, -2.2, 112, 0.9, 0],
      ]);
      for (let port = 52; port <= 63; port += 5.4) dot(sheet, port, -20, 1, paper);
      paintName(sheet, look.sign, -2, -8.4, 54, paper);
    },
  );
}

/** What carried the world's goods from the 1860s on: an iron hull, a screw under the stern and holds before and behind the bridge. */
export const steamship: Ship = {
  draw: (pen, voyage) => {
    const { look, wreck } = voyage;
    mast(pen, -36, -wreck * 0.5, look.tones.ink);
    mast(pen, 35, wreck * 0.7, look.tones.ink);
    house(pen, voyage);
    hull(pen, voyage);
    flagstaff(pen, -66, -26, 19, look);
  },
  air: (pen, { look, wreck }) => {
    if (wreck > 0.5) return;
    const plume = { x: -9, y: -73, puffs: 9, size: 4.4, rise: 15, wind: -54, seed: 6, speed: 0.14 };
    smoke(pen, plume, look.time, WARM[2], 0.75 * (1 - wreck * 2));
  },
  breakAt: 22,
  fires: [
    { x: -4, y: -38, width: 26, height: 38, seed: 4 },
    { x: 36, y: -20, width: 20, height: 34, seed: 9 },
    { x: -38, y: -20, width: 18, height: 26, seed: 12 },
  ],
};
