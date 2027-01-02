import { box, cuts, dot, outline, smoke } from '../../pen/marks.js';
import type { Pen } from '../../pen/pen.js';
import { CREAM, WARM } from '../../pen/tones.js';
import { segment } from '../segment.js';
import { paintName } from './name.js';
import { flagstaff, type Ship, type Voyage } from './ship.js';

const FUNNELS = [-34, -14, 6, 26] as const;

/** Four funnels, all leaning a little back. They fall one after the other when she is wrecked. */
function funnels(pen: Pen, { look, wreck }: Voyage): void {
  const { ink, cut, paper } = look.tones;
  segment(pen, [-54, -20], [-57, -62 + wreck * 16], ink, 1.6);
  segment(pen, [50, -22], [48 + wreck * 14, -64 + wreck * 20], ink, 1.6);
  segment(pen, [-57, -60 + wreck * 14], [48 + wreck * 12, -62 + wreck * 20], ink, 0.4);
  for (const [index, x] of FUNNELS.entries()) {
    pen.save();
    pen.translate(x, -39);
    pen.rotate(-0.1 + wreck * (index % 2 === 0 ? -0.5 : 0.8));
    box(pen, -4, -25, 8, 27, ink);
    box(pen, -4, -18, 8, 9, paper);
    cuts(pen, cut, [[-1.6, -7, 6, 0.6, 1.57]]);
    pen.restore();
  }
}

/** White decks over a black hull, with a window for every cabin and the boats along the top. */
function decks(pen: Pen, { look }: Voyage): void {
  const { ink, paper } = look.tones;
  box(pen, -46, -40, 84, 9, ink);
  box(pen, -52, -32, 100, 12, ink);
  box(pen, -50, -31, 96, 10, CREAM, 0.1);
  for (let index = 0; index < 19; index += 1) box(pen, -47.6 + index * 5, -28, 2.6, 4, ink, 0);
  for (let index = 0; index < 13; index += 1) box(pen, -42 + index * 6, -37, 3, 3, CREAM, 0);
  for (const x of [-42, -24, -4, 16]) {
    box(pen, x, -43, 9, 2.8, ink);
    segment(pen, [x + 1, -42], [x + 8, -42], paper, 0.6);
  }
}

function hull(pen: Pen, { look }: Voyage): void {
  const { ink, cut, mid, paper } = look.tones;
  pen.sprite(
    `boat liner hull ${look.sign} ${ink}`,
    { left: -74, top: -30, width: 148, height: 34 },
    look.detail,
    (sheet) => {
      outline(
        sheet,
        [
          [-71, -21],
          [-40, -20],
          [40, -20],
          [71, -24],
          [68, 0],
          [-58, 0],
          [-61, -8],
          [-69, -13],
        ],
        0.2,
        6,
      );
      sheet.fill(ink);
      cuts(sheet, cut, [[-67, -18, 134, 0.8, -0.012]]);
      cuts(sheet, mid, [
        [-57, -3.6, 123, 1.3, 0],
        [-54, -1.6, 116, 0.8, 0],
      ]);
      for (let port = -56; port <= 60; port += 5.8) dot(sheet, port, -14.4, 0.9, paper);
      paintName(sheet, look.sign, -6, -5.4, 52, paper);
    },
  );
}

/** The great passenger ship of the Atlantic, from about 1900 on. */
export const liner: Ship = {
  draw: (pen, voyage) => {
    funnels(pen, voyage);
    decks(pen, voyage);
    hull(pen, voyage);
    flagstaff(pen, -67, -20, 18, voyage.look);
  },
  air: (pen, { look, wreck }) => {
    if (wreck > 0.5) return;
    for (const [index, x] of FUNNELS.slice(0, 3).entries()) {
      const plume = { x: x - 3, y: -66, puffs: 7, size: 3.4, rise: 13, wind: -48, seed: 3 + index * 4, speed: 0.13 };
      smoke(pen, plume, look.time, WARM[2], 0.6 * (1 - wreck * 2));
    }
  },
  breakAt: 12,
  fires: [
    { x: -20, y: -38, width: 24, height: 36, seed: 5 },
    { x: 30, y: -38, width: 20, height: 32, seed: 10 },
    { x: 4, y: -40, width: 16, height: 24, seed: 13 },
  ],
};
