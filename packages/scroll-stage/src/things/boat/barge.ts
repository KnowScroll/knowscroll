import { blob, box, cuts, line, pane, shape, smoke } from '../../pen/marks.js';
import type { Pen } from '../../pen/pen.js';
import { WARM } from '../../pen/tones.js';
import { crewStanding } from './crew.js';
import { paintName } from './name.js';
import { pennant, type Ship, type Voyage } from './ship.js';

/** A sign this short is the mark stamped on the bales, as on the Indian cotton; a longer one is the name on the hull. */
const STAMP = 5;

/** A bale of cotton in its wrapper, with two cords round it. */
function bale(pen: Pen, x: number, y: number, seed: number, ink: string, paper: string): void {
  shape(
    pen,
    [
      [x, y],
      [x + 21.4, y - 0.9],
      [x + 22.2, y + 14.6],
      [x + 0.9, y + 15.4],
    ],
    paper,
    0.7,
    seed,
  );
  pen.beginPath();
  pen.moveTo(x, y);
  pen.lineTo(x + 21.4, y - 0.9);
  pen.lineTo(x + 22.2, y + 14.6);
  pen.lineTo(x + 0.9, y + 15.4);
  pen.closePath();
  pen.stroke(ink, 1.3);
  line(
    pen,
    [
      [x + 6, y - 0.3],
      [x + 6.4, y + 15],
    ],
    ink,
    0.9,
  );
  line(
    pen,
    [
      [x + 15.4, y - 0.6],
      [x + 15.8, y + 14.8],
    ],
    ink,
    0.9,
  );
}

/** Two tiers of bales; when she is wrecked the top ones slide off. */
function cargo(pen: Pen, { look, wreck }: Voyage): void {
  const { ink, paper } = look.tones;
  const stamped = look.sign !== '' && look.sign.length <= STAMP;
  for (let tier = 0; tier < 2; tier += 1)
    for (let index = 0; index < 4 - tier; index += 1) {
      const slide = tier === 1 || index % 3 === 0 ? wreck : 0;
      pen.save();
      pen.translate(-46 + index * 22.6 + tier * 11.3, -32.4 - tier * 14.6);
      pen.translate(slide * (index - 1.2) * 13, slide * (tier * 20 + 6));
      pen.rotate(slide * (index - 1.4) * 0.45);
      bale(pen, 0, 0, index + tier * 5, ink, paper);
      if (stamped && (index + tier) % 2 === 0) paintName(pen, look.sign, 11.2, 10.4, 19, ink);
      pen.restore();
    }
}

function hull(pen: Pen, { look }: Voyage): void {
  const { ink, cut, mid, paper } = look.tones;
  pen.sprite(
    `boat barge hull ${look.sign} ${look.tones.ink}`,
    { left: -72, top: -44, width: 144, height: 48 },
    look.detail,
    (sheet) => {
      blob(
        sheet,
        [
          [-69, -20],
          [-61, -15],
          [-6, -13],
          [58, -15],
          [71, -22],
          [69, -9],
          [61, 0],
          [-57, 0],
          [-66, -7],
        ],
        ink,
      );
      cuts(sheet, cut, [[-65, -14.6, 131, 0.95, 0.008]]);
      cuts(sheet, mid, [
        [-58, -9.4, 46, 0.8, 0.02],
        [8, -10, 52, 0.8, -0.03],
        [-54, -3.4, 108, 0.7, 0],
      ]);
      if (look.sign.length > STAMP) paintName(sheet, look.sign, -6, -4.2, 62, paper);
      // The cabin aft of the load, its window and its stove pipe.
      shape(
        sheet,
        [
          [49, -15],
          [49, -29],
          [65.4, -29],
          [66.2, -17.6],
        ],
        ink,
        0.3,
      );
      box(sheet, 47.6, -31, 19.4, 3, ink, 0.2);
      pane(sheet, { x: 54, y: -26, width: 6, height: 5.4 }, paper);
      box(sheet, 59.4, -38.4, 2.8, 9, ink, 0);
      box(sheet, 58.6, -39.4, 4.4, 2, ink, 0);
      cuts(sheet, cut, [[50.4, -27.6, 13, 0.5]]);
    },
  );
}

export const barge: Ship = {
  draw: (pen, voyage) => {
    const { look, wreck } = voyage;
    const { ink } = look.tones;
    cargo(pen, voyage);
    line(
      pen,
      [
        [68, -20],
        [68 + wreck * 6, -54 + wreck * 16],
      ],
      ink,
      1.6,
    );
    pennant(pen, 68 + wreck * 6, -54 + wreck * 16, 13, look);
    if (wreck < 0.4) {
      const hands = crewStanding(pen, { x: -57, y: -15, height: 30, facing: 1, hat: 'cap' }, ink);
      // He leans on the long pole to shove her along.
      line(
        pen,
        [
          [hands[0] + 5, hands[1] - 7],
          [-69, 0],
        ],
        ink,
        1.7,
      );
    }
    hull(pen, voyage);
  },
  air: (pen, { look, wreck }) => {
    if (wreck > 0.5) return;
    const plume = { x: 60.8, y: -40, puffs: 4, size: 2.6, rise: 18, wind: -15, seed: 4, speed: 0.16 };
    smoke(pen, plume, look.time, WARM[2], 0.6 * (1 - wreck * 2));
  },
  breakAt: 9,
  fires: [
    { x: -22, y: -46, width: 30, height: 36, seed: 7 },
    { x: 20, y: -40, width: 26, height: 30, seed: 3 },
    { x: 56, y: -30, width: 14, height: 22, seed: 10 },
  ],
};
