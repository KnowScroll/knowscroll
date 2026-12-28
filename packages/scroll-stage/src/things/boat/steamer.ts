import { box, cuts, dot, line, outline, ring, smoke } from '../../pen/marks.js';
import { TAU } from '../../pen/numbers.js';
import type { Pen } from '../../pen/pen.js';
import { CREAM, WARM } from '../../pen/tones.js';
import { paintName } from './name.js';
import { flagstaff, type Ship, type Voyage } from './ship.js';

const PADDLE = { x: -4, y: -17, radius: 21 } as const;

function funnelAndMasts(pen: Pen, { look, wreck }: Voyage): void {
  const { ink, cut, paper } = look.tones;
  line(
    pen,
    [
      [-50, -28],
      [-52, -66 + wreck * 14],
    ],
    ink,
    2,
  );
  line(
    pen,
    [
      [-52, -64 + wreck * 14],
      [-30, -36],
    ],
    ink,
    0.6,
  );
  line(
    pen,
    [
      [52, -24],
      [52 + wreck * 14, -62 + wreck * 22],
    ],
    ink,
    2,
  );
  pen.save();
  pen.translate(15, -34);
  pen.rotate(-0.08 + wreck * 0.9);
  box(pen, -6.5, -42, 13, 44, ink);
  box(pen, -8, -45, 16, 5, ink);
  box(pen, -6.5, -34, 13, 6, paper);
  cuts(pen, cut, [
    [-3.6, -26, 24, 0.9, 1.57],
    [-3.6, -40, 4, 0.7, 1.57],
  ]);
  pen.restore();
}

function hull(pen: Pen, { look }: Voyage): void {
  const { ink, cut, mid, paper } = look.tones;
  pen.sprite(
    `boat steamer hull ${look.tones.ink}`,
    { left: -72, top: -46, width: 144, height: 50 },
    look.detail,
    (sheet) => {
      // The saloon with its row of windows, and the rail of the deck over it.
      box(sheet, -44, -37, 76, 18, ink);
      box(sheet, -48, -39, 84, 3.4, ink);
      for (let index = 0; index < 10; index += 1) box(sheet, -40 + index * 7.2, -33.5, 3.8, 6.6, CREAM, 0.2);
      for (let post = -46; post <= 34; post += 10)
        line(
          sheet,
          [
            [post, -39],
            [post, -43.5],
          ],
          ink,
          0.9,
        );
      line(
        sheet,
        [
          [-47, -43.5],
          [35, -43.5],
        ],
        ink,
        0.9,
      );
      outline(
        sheet,
        [
          [-67, -24],
          [-40, -22],
          [36, -22],
          [68, -30],
          [61, -14],
          [50, 0],
          [-56, 0],
          [-64, -10],
        ],
        0.4,
        7,
      );
      sheet.fill(ink);
      cuts(sheet, cut, [
        [-64, -20, 40, 0.9, 0.02],
        [22, -19.4, 44, 0.9, -0.13],
      ]);
      cuts(sheet, mid, [
        [-58, -6.5, 116, 1.2, 0],
        [-52, -3, 100, 0.9, 0],
      ]);
      for (let port = 30; port <= 52; port += 7.4) dot(sheet, port, -14.5, 1.3, paper);
      line(
        sheet,
        [
          [62, -26],
          [58, -16],
        ],
        paper,
        0.9,
      );
    },
  );
}

/** The wheel turns under its box; the box carries the name, as on the old river boats. */
function paddle(pen: Pen, { look, stroke, wreck }: Voyage): void {
  const { ink, cut, paper } = look.tones;
  const { x, y, radius } = PADDLE;
  pen.beginPath();
  pen.arc(x, y, radius - 3, 0, Math.PI);
  pen.fill(ink);
  for (let blade = 0; blade < 10; blade += 1) {
    const angle = stroke * 0.7 + (blade / 10) * TAU;
    if (Math.sin(angle) < 0.05) continue;
    const reach = radius - 1;
    line(
      pen,
      [
        [x, y],
        [x + Math.cos(angle) * reach, y + Math.sin(angle) * reach],
      ],
      cut,
      0.8,
    );
    pen.save();
    pen.translate(x + Math.cos(angle) * reach, y + Math.sin(angle) * reach);
    pen.rotate(angle);
    box(pen, -2.2, -3.6, 4, 7.2, ink, 0.1);
    pen.restore();
  }
  pen.save();
  pen.translate(0, wreck * 3);
  pen.beginPath();
  pen.arc(x, y, radius + 3, Math.PI, TAU);
  pen.closePath();
  pen.fill(ink);
  pen.beginPath();
  pen.arc(x, y, radius + 1, Math.PI + 0.12, TAU - 0.12);
  pen.stroke(paper, 1);
  // Louvres like the rays of a fan.
  cuts(
    pen,
    cut,
    Array.from({ length: 9 }, (_, index) => {
      const angle = Math.PI + 0.22 + index * 0.337;
      return [x + Math.cos(angle) * 12.5, y + Math.sin(angle) * 12.5, 7.4, 0.7, angle] as const;
    }),
  );
  ring(pen, x, y - 1, 3, 1, cut);
  if (look.sign !== '') box(pen, x - 22, y - 10.6, 44, 9.6, ink, 0.2);
  paintName(pen, look.sign, x, y - 2.8, 41, paper);
  pen.restore();
}

export const steamer: Ship = {
  draw: (pen, voyage) => {
    funnelAndMasts(pen, voyage);
    hull(pen, voyage);
    paddle(pen, voyage);
    flagstaff(pen, -62, -24, 22, voyage.look);
  },
  air: (pen, { look, wreck }) => {
    if (wreck > 0.5) return;
    const plume = { x: 12, y: -82, puffs: 8, size: 4.2, rise: 16, wind: -52, seed: 3, speed: 0.14 };
    smoke(pen, plume, look.time, WARM[2], 0.75 * (1 - wreck * 2));
  },
  breakAt: 30,
  fires: [
    { x: -26, y: -40, width: 26, height: 40, seed: 3 },
    { x: 34, y: -22, width: 20, height: 34, seed: 8 },
    { x: 2, y: -40, width: 18, height: 26, seed: 11 },
  ],
};
