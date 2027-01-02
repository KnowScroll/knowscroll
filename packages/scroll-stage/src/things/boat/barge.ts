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

/** A cask stood on end: staves that swell in the middle, and iron hoops. */
function barrel(pen: Pen, x: number, ink: string, paper: string): void {
  blob(
    pen,
    [
      [x + 2, 0],
      [x + 8, -0.6],
      [x + 14, 0],
      [x + 16, 8],
      [x + 14, 16],
      [x + 8, 16.6],
      [x + 2, 16],
      [x, 8],
    ],
    ink,
  );
  for (const y of [3, 13])
    line(
      pen,
      [
        [x + 1, y],
        [x + 8, y + 0.8],
        [x + 15, y],
      ],
      paper,
      1.1,
    );
  for (const stave of [4.6, 8, 11.4])
    line(
      pen,
      [
        [x + stave, 4.6],
        [x + stave, 11.6],
      ],
      paper,
      0.45,
    );
}

/** A full sack tied at the neck, its two ears standing up. */
function sack(pen: Pen, x: number, ink: string, paper: string): void {
  const spots = [
    [x + 1, 15],
    [x, 7],
    [x + 5, 2.6],
    [x + 6, 1],
    [x + 3, -2.6],
    [x + 8.6, -0.6],
    [x + 13, -3],
    [x + 11, 1.4],
    [x + 12.4, 3],
    [x + 17, 8],
    [x + 16, 15],
    [x + 8, 16],
  ] as const;
  blob(pen, spots, paper);
  line(pen, [...spots, spots[0]], ink, 1.1);
  line(
    pen,
    [
      [x + 5, 2.4],
      [x + 12.6, 2.8],
    ],
    ink,
    1.6,
  );
  cuts(pen, ink, [[x + 6, 5, 8, 0.3, 1.9]]);
}

/** Casks aft, bales amidships, sacks forward and on top, all under a rope; when she is wrecked they slide off. */
function cargo(pen: Pen, { look, wreck }: Voyage): void {
  const { ink, paper } = look.tones;
  const stamped = look.sign !== '' && look.sign.length <= STAMP;
  const load = [
    { kind: 'barrel', x: -46, y: -31 },
    { kind: 'barrel', x: -30, y: -31 },
    { kind: 'bale', x: -11, y: -30 },
    { kind: 'bale', x: 12, y: -30 },
    { kind: 'sack', x: 33, y: -31 },
    { kind: 'barrel', x: -38, y: -47 },
    { kind: 'bale', x: -18, y: -45 },
    { kind: 'sack', x: 8, y: -46 },
    { kind: 'sack', x: 25, y: -44 },
  ] as const;
  load.forEach(({ kind, x, y }, index) => {
    const slide = y < -40 || index % 3 === 0 ? wreck : 0;
    pen.save();
    pen.translate(x + slide * (index - 4) * 6, y + slide * (y < -40 ? 30 : 8));
    pen.rotate(slide * (index - 4) * 0.2);
    if (kind === 'barrel') barrel(pen, 0, ink, paper);
    else if (kind === 'sack') sack(pen, 0, ink, paper);
    else {
      bale(pen, 0, 0, index, ink, paper);
      if (stamped) paintName(pen, look.sign, 11.2, 10.4, 19, ink);
    }
    pen.restore();
  });
  if (wreck < 0.4)
    line(
      pen,
      [
        [-52, -17],
        [-38, -48],
        [-14, -44],
        [6, -47],
        [38, -42],
        [52, -17],
      ],
      ink,
      1,
    );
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
