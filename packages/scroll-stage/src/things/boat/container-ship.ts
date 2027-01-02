import { box, cuts, line, outline, pane, smoke } from '../../pen/marks.js';
import type { Pen } from '../../pen/pen.js';
import { WARM } from '../../pen/tones.js';
import { paintName } from './name.js';
import { flagstaff, type Ship, type Voyage } from './ship.js';

/** How many boxes stand in each stack, from aft to the bow. */
const STACKS = [3, 4, 4, 3, 4, 2] as const;

/** Steel boxes in ribbed rows; in a wreck the upper ones go over the side. */
function containers(pen: Pen, { look, wreck }: Voyage): void {
  const { ink, mid, paper } = look.tones;
  const skins = [paper, mid, ink] as const;
  STACKS.forEach((high, stack) => {
    for (let tier = 0; tier < high; tier += 1) {
      const slide = tier >= 1 ? wreck * (tier / high) : 0;
      const skin = skins[(stack + tier * 2) % skins.length] ?? paper;
      pen.save();
      pen.translate(-32 + stack * 15 + slide * (stack - 2) * 16, -27 - tier * 8.4 + slide * 30);
      pen.rotate(slide * (stack - 2.4) * 0.5);
      box(pen, 0, 0, 14, 7.8, ink, 0);
      box(pen, 0.9, 0.9, 12.2, 6, skin, 0);
      for (const x of [3.4, 6, 8.6, 11])
        line(
          pen,
          [
            [x, 1.6],
            [x, 6.2],
          ],
          skin === ink ? mid : ink,
          0.55,
        );
      pen.restore();
    }
  });
}

/** The tall white house aft with the bridge at its top, and the funnel behind it. */
function house(pen: Pen, { look }: Voyage): void {
  const { ink, paper } = look.tones;
  box(pen, -60, -48, 8, 22, ink, 0.2);
  box(pen, -61, -45, 10, 2.4, paper, 0.1);
  box(pen, -51, -58, 15, 39, ink, 0.2);
  box(pen, -49.6, -56.6, 12.2, 37, paper, 0.2);
  box(pen, -54, -59.6, 21, 6, ink, 0.2);
  for (const x of [-52, -47, -42, -37]) pane(pen, { x, y: -58, width: 3.4, height: 2.8 }, paper);
  for (const y of [-49, -42, -35]) for (const x of [-47.6, -42.6]) pane(pen, { x, y, width: 2.6, height: 2.8 }, ink);
  line(
    pen,
    [
      [-44, -59],
      [-44, -72],
    ],
    ink,
    1.2,
  );
  line(
    pen,
    [
      [-49, -67],
      [-39, -67],
    ],
    ink,
    0.8,
  );
}

function hull(pen: Pen, { look }: Voyage): void {
  const { ink, cut, mid, paper } = look.tones;
  pen.sprite(
    `boat container-ship hull ${look.sign} ${ink}`,
    { left: -72, top: -30, width: 144, height: 34 },
    look.detail,
    (sheet) => {
      outline(
        sheet,
        [
          [-69, -22],
          [56, -18],
          [58, -23],
          [70, -24],
          [63, -9],
          [69, -3],
          [62, 0],
          [-63, 0],
          [-69, -10],
        ],
        0.3,
        23,
      );
      sheet.fill(ink);
      cuts(sheet, cut, [[-68, -16.6, 132, 0.8, 0.02]]);
      cuts(sheet, mid, [
        [-66, -3.4, 126, 1.2, 0],
        [62, -20, 9, 0.6, 2.2],
      ]);
      paintName(sheet, look.sign, 4, -6.6, 80, paper);
    },
  );
}

export const containerShip: Ship = {
  draw: (pen, voyage) => {
    house(pen, voyage);
    containers(pen, voyage);
    hull(pen, voyage);
    flagstaff(pen, -65, -21, 14, voyage.look);
  },
  air: (pen, { look, wreck }) => {
    if (wreck > 0.5) return;
    const plume = { x: -56, y: -49, puffs: 5, size: 3.2, rise: 22, wind: -16, seed: 6, speed: 0.2 };
    smoke(pen, plume, look.time, WARM[2], 0.8 * (1 - wreck * 2));
  },
  breakAt: 14,
  fires: [
    { x: -12, y: -48, width: 30, height: 30, seed: 7 },
    { x: 26, y: -48, width: 28, height: 34, seed: 2 },
    { x: -44, y: -56, width: 16, height: 24, seed: 11 },
  ],
};
