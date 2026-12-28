import { curve, cuts, line, outline, type Spot } from '../../pen/marks.js';
import { mix } from '../../pen/numbers.js';
import type { Pen } from '../../pen/pen.js';
import { crewStanding } from './crew.js';
import { pennant, type Ship, type Voyage } from './ship.js';

/** Cloth goes from a full sail to rags as the boat is wrecked. */
const torn = (whole: Spot, ragged: Spot, wreck: number): Spot => [
  mix(whole[0], ragged[0], wreck),
  mix(whole[1], ragged[1], wreck),
];

/** A gaff mainsail: the boom under it, the gaff over it, and seams that follow the belly of the cloth. */
function mainsail(pen: Pen, { look, wreck }: Voyage): void {
  const { ink, paper, mid } = look.tones;
  const corners: readonly [Spot, ...Spot[]] = [
    torn([0, -70], [0, -66], wreck),
    torn([-33, -87], [-24, -70], wreck),
    torn([-39, -70], [-9, -61], wreck),
    torn([-45, -52], [-28, -50], wreck),
    torn([-49, -34], [-12, -43], wreck),
    torn([-24, -32], [-31, -33], wreck),
    torn([0, -31], [0, -31], wreck),
  ];
  pen.beginPath();
  const [first, ...others] = corners;
  pen.moveTo(...first);
  others.forEach((spot) => pen.lineTo(...spot));
  pen.closePath();
  pen.stroke(ink, 2.4);
  pen.fill(paper);
  pen.beginPath();
  for (const [from, to] of [
    [-10, -13],
    [-21, -27],
    [-31, -40],
  ] as const) {
    pen.moveTo(from, -75 - from * 0.5 + wreck * 14);
    pen.quadraticCurveTo(from - 6, -55, to * (1 - wreck * 0.5), -33 - wreck * 6);
  }
  pen.stroke(mid, 0.6);
  cuts(pen, mid, [
    [-2, -40, 24 * (1 - wreck * 0.6), 0.9, 3.2],
    [-2, -50, 17 * (1 - wreck * 0.6), 0.8, 3.3],
  ]);
  line(
    pen,
    [
      [1, -31],
      [-50, -34 + wreck * 7],
    ],
    ink,
    2.6,
  );
  line(
    pen,
    [
      [1, -70 + wreck * 6],
      [-34 + wreck * 9, -88 + wreck * 18],
    ],
    ink,
    2.2,
  );
}

function headsail(pen: Pen, { look, wreck }: Voyage): void {
  const { ink, paper, mid } = look.tones;
  const peak = torn([4, -79], [9, -54], wreck);
  const tack = torn([64, -33], [38, -30], wreck);
  const clew = torn([11, -31], [13, -27], wreck);
  pen.beginPath();
  pen.moveTo(...peak);
  pen.quadraticCurveTo(...torn([42, -60], [16, -42], wreck), ...tack);
  pen.quadraticCurveTo(...torn([36, -36], [24, -46], wreck), ...clew);
  pen.quadraticCurveTo(...torn([12, -54], [6, -36], wreck), ...peak);
  pen.closePath();
  pen.stroke(ink, 2.2);
  pen.fill(paper);
  cuts(pen, mid, [[14, -37, 33 * (1 - wreck * 0.6), 0.7, -0.05]]);
  pen.beginPath();
  pen.moveTo(12, -40);
  pen.quadraticCurveTo(22, -56, 8, -70 + wreck * 14);
  pen.stroke(mid, 0.6);
}

/** The mast stands, or has snapped above the deck and hangs over the side. */
function mast(pen: Pen, voyage: Voyage): void {
  const { look, wreck } = voyage;
  const { ink } = look.tones;
  line(
    pen,
    [
      [2, -21],
      [2, -48],
    ],
    ink,
    3.4,
  );
  pen.save();
  pen.translate(2, -47);
  pen.rotate(wreck * 0.95);
  pen.translate(-2, 47);
  line(
    pen,
    [
      [2, -46],
      [2, -91],
    ],
    ink,
    2.8,
  );
  line(
    pen,
    [
      [2, -88],
      [64, -32],
    ],
    ink,
    0.6,
  );
  line(
    pen,
    [
      [2, -88],
      [-19, -23],
    ],
    ink,
    0.6,
  );
  mainsail(pen, voyage);
  headsail(pen, voyage);
  pennant(pen, 2, -92, 17, look);
  pen.restore();
}

function hull(pen: Pen, { look }: Voyage): void {
  const { ink, cut, mid } = look.tones;
  pen.sprite(
    `boat sail hull ${look.tones.ink}`,
    { left: -70, top: -36, width: 140, height: 40 },
    look.detail,
    (sheet) => {
      // The bowsprit, then the hull with a counter stern and a long forefoot.
      line(
        sheet,
        [
          [46, -23],
          [70, -34],
        ],
        ink,
        2.4,
      );
      outline(
        sheet,
        [
          [-60, -25],
          [-34, -20.5],
          [0, -19],
          [30, -20],
          [59, -28],
          [50, -13],
          [36, -2],
          [16, 0],
          [-30, 0],
          [-44, -8],
          [-52, -17],
        ],
        0.5,
        5,
      );
      sheet.fill(ink);
      cuts(sheet, cut, [
        [-55, -21.6, 52, 1.1, 0.075],
        [-3, -17.4, 56, 1.1, -0.11],
      ]);
      cuts(sheet, mid, [
        [-43, -12.6, 50, 0.9, 0.04],
        [6, -10, 38, 0.9, -0.14],
        [-32, -5.6, 58, 0.9, 0],
      ]);
    },
  );
}

export const sail: Ship = {
  draw: (pen, voyage) => {
    const { look, wreck } = voyage;
    mast(pen, voyage);
    if (wreck < 0.4) {
      const hands = crewStanding(pen, { x: -38, y: -19, height: 24, facing: 1, hat: 'cap' }, look.tones.ink);
      line(pen, [hands, [-57, -27]], look.tones.ink, 1.8);
    }
    hull(pen, voyage);
    // The rudder hangs under the counter.
    curve(pen, [
      [-55, -23],
      [-60, -10],
      [-58, 0],
      [-47, -1],
      [-46, -10],
      [-50, -20],
    ]);
    pen.fill(look.tones.ink);
  },
  breakAt: 20,
  fires: [
    { x: 14, y: -20, width: 24, height: 46, seed: 2 },
    { x: -24, y: -31, width: 22, height: 36, seed: 6 },
    { x: 40, y: -23, width: 16, height: 24, seed: 9 },
  ],
};
