import { curve, cuts, line, outline, type Spot } from '../../pen/marks.js';
import { mix } from '../../pen/numbers.js';
import type { Pen } from '../../pen/pen.js';
import { crewStanding } from './crew.js';
import { paintName } from './name.js';
import { pennant, type Ship, type Voyage } from './ship.js';

/** The round merchant ship of Rome and of the Hanse: a deep belly, high ends, one mast, one square sail, a steering oar. */

const drawnTo = (whole: Spot, ragged: Spot, wreck: number): Spot => [
  mix(whole[0], ragged[0], wreck),
  mix(whole[1], ragged[1], wreck),
];

/** The one great sail, full of wind towards the bow, sewn in cloths, with a row of reef points. */
function sailCloth(pen: Pen, { look, wreck }: Voyage): void {
  const { ink, paper, mid } = look.tones;
  const headLeft: Spot = [-32, -80];
  const headRight: Spot = [34, -80];
  const footRight = drawnTo([37, -38], [13, -52], wreck);
  const footLeft = drawnTo([-29, -36], [-25, -56], wreck);
  pen.beginPath();
  pen.moveTo(...headLeft);
  pen.lineTo(...headRight);
  pen.quadraticCurveTo(...drawnTo([50, -60], [18, -66], wreck), ...footRight);
  pen.quadraticCurveTo(...drawnTo([6, -46], [-4, -72], wreck), ...footLeft);
  pen.quadraticCurveTo(...drawnTo([-20, -60], [-34, -66], wreck), ...headLeft);
  pen.closePath();
  pen.stroke(ink, 2.4);
  pen.fill(paper);
  pen.beginPath();
  for (const x of [-18, -4, 10, 22]) {
    pen.moveTo(x, -79);
    pen.quadraticCurveTo(x + 13, -61, x + 3 - wreck * 6, -41 - wreck * 16);
  }
  pen.stroke(mid, 0.8);
  for (let index = 0; index < 10; index += 1)
    line(
      pen,
      [
        [-22 + index * 6.2, -67 + Math.sin((index / 9) * Math.PI) * 2],
        [-21.4 + index * 6.2, -63.6 + Math.sin((index / 9) * Math.PI) * 2],
      ],
      ink,
      0.9,
    );
}

function rig(pen: Pen, voyage: Voyage): void {
  const { look, wreck } = voyage;
  const { ink } = look.tones;
  pen.save();
  // Wrecked, the mast goes over the side.
  pen.translate(2, -22);
  pen.rotate(wreck * 0.85);
  pen.translate(-2, 22);
  line(
    pen,
    [
      [2, -20],
      [2, -87],
    ],
    ink,
    3.2,
  );
  for (const [x, y] of [
    [-55, -33],
    [59, -34],
  ] as const)
    line(
      pen,
      [
        [2, -86],
        [x, y],
      ],
      ink,
      0.6,
    );
  sailCloth(pen, voyage);
  line(
    pen,
    [
      [-36, -79.6],
      [38, -80.4],
    ],
    ink,
    2.8,
  );
  pennant(pen, 2, -91, 15, look);
  line(
    pen,
    [
      [2, -86],
      [2, -92],
    ],
    ink,
    1.6,
  );
  pen.restore();
}

/** The hull is built of overlapping planks; stem and stern sweep high. */
function hull(pen: Pen, { look }: Voyage): void {
  const { ink, cut, mid, paper } = look.tones;
  pen.sprite(
    `boat square-sail hull ${look.sign} ${ink}`,
    { left: -72, top: -46, width: 144, height: 50 },
    look.detail,
    (sheet) => {
      outline(
        sheet,
        [
          [-60, -44],
          [-54, -40],
          [-46, -25],
          [-24, -20],
          [20, -20],
          [46, -26],
          [57, -41],
          [66, -45],
          [64, -26],
          [54, -9],
          [36, 0],
          [-32, 0],
          [-52, -9],
          [-61, -26],
        ],
        0.4,
        17,
      );
      sheet.fill(ink);
      // The planks follow the sheer.
      for (const [sag, height, colour] of [
        [0, -22, cut],
        [1, -15, mid],
        [2, -8.6, mid],
      ] as const) {
        curve(
          sheet,
          [
            [-55, height - 7 + sag],
            [-28, height + 2],
            [6, height + 3],
            [34, height + 1.4],
            [57, height - 8 + sag],
          ],
          false,
        );
        sheet.stroke(colour, height === -22 ? 1.1 : 0.8);
      }
      cuts(sheet, cut, [
        [-59, -39, 16, 0.7, 1.15],
        [63, -40, 15, 0.7, 2.0],
      ]);
      paintName(sheet, look.sign, 4, -5.4, 62, paper);
    },
  );
}

/** The broad oar over the quarter that she is steered with, and the man at it. */
function helm(pen: Pen, { look, wreck }: Voyage): void {
  const { ink } = look.tones;
  if (wreck > 0.4) return;
  const hands = crewStanding(pen, { x: -42, y: -22, height: 25, facing: 1, hat: 'bare' }, ink);
  line(pen, [hands, [-53, -10]], ink, 1.6);
}

function steeringOar(pen: Pen, { look, wreck }: Voyage): void {
  const { ink, cut } = look.tones;
  if (wreck > 0.6) return;
  line(
    pen,
    [
      [-46, -30],
      [-60, -6],
    ],
    ink,
    2.2,
  );
  curve(pen, [
    [-58, -12],
    [-63, -8],
    [-68, 2],
    [-63, 3],
    [-58, -5],
  ]);
  pen.fill(ink);
  cuts(pen, cut, [[-47.6, -28, 22, 0.55, 2.1]]);
}

export const squareSail: Ship = {
  draw: (pen, voyage) => {
    rig(pen, voyage);
    helm(pen, voyage);
    hull(pen, voyage);
    steeringOar(pen, voyage);
  },
  breakAt: 10,
  fires: [
    { x: -18, y: -22, width: 26, height: 44, seed: 4 },
    { x: 26, y: -22, width: 24, height: 38, seed: 8 },
    { x: 4, y: -50, width: 18, height: 28, seed: 12 },
  ],
};
