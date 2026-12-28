import { blob, curve, cuts, dot, line, outline, ring, type Spot } from '../../pen/marks.js';
import { mix } from '../../pen/numbers.js';
import type { Pen } from '../../pen/pen.js';
import { pennant, type Ship, type Voyage } from './ship.js';

const OARS = 10;

/** One bank of oars that pull together. */
function oars(pen: Pen, { stroke, wreck }: Voyage, shift: number, colour: string, edge: string | null): void {
  const swing = Math.cos(stroke + shift) * 6;
  const lift = Math.max(0, -Math.sin(stroke + shift)) * 4;
  for (let index = 0; index < OARS; index += 1) {
    const x = -36 + index * 8.2 + shift * 6;
    // In a wreck the oars lie every way, and some are gone.
    if (wreck > 0.5 && index % 3 === 0) continue;
    const loose = wreck * Math.sin(index * 2.3) * 16;
    const blade: Spot = [x - 14 - swing + loose, 3 - lift];
    line(pen, [[x, -14], blade], colour, 2.2);
    line(pen, [[mix(x, blade[0], 0.74), mix(-14, blade[1], 0.74)], blade], colour, 3.6);
    // Pale wood against the black hull.
    if (edge !== null) line(pen, [[x, -14], blade], edge, 0.9);
  }
}

/** The square sail on its yard, striped, bellying towards the bow. */
function rig(pen: Pen, { look, wreck }: Voyage): void {
  const { ink, paper, mid } = look.tones;
  pen.save();
  pen.translate(-2, -24);
  pen.rotate(wreck * 0.75);
  line(
    pen,
    [
      [0, 4],
      [0, -62],
    ],
    ink,
    3,
  );
  const foot = wreck * 14;
  pen.beginPath();
  pen.moveTo(-28, -53);
  pen.quadraticCurveTo(2, -51, 31, -55);
  pen.quadraticCurveTo(42 - wreck * 16, -36, 30 - wreck * 18, -14 - foot);
  pen.lineTo(14 - wreck * 4, -19);
  pen.quadraticCurveTo(8, -12, 2, -18 - foot);
  pen.lineTo(-8 + wreck * 4, -12);
  pen.quadraticCurveTo(-14, -13, -23 + wreck * 14, -15 - foot);
  pen.quadraticCurveTo(-14, -34, -28, -53);
  pen.closePath();
  pen.stroke(ink, 2.2);
  pen.fill(paper);
  // Stripes of dyed cloth, following the belly.
  pen.save();
  pen.clip();
  pen.beginPath();
  for (const x of [-18, -1, 16]) {
    pen.moveTo(x, -55);
    pen.quadraticCurveTo(x + 10, -34, x + 2, -8);
    pen.lineTo(x + 9, -8);
    pen.quadraticCurveTo(x + 18, -34, x + 7, -55);
    pen.closePath();
  }
  pen.fill(ink);
  cuts(pen, mid, [
    [-20, -24, 50, 0.7, -0.04],
    [-22, -40, 52, 0.7, -0.03],
  ]);
  pen.restore();
  line(
    pen,
    [
      [-32, -53],
      [2, -51.6],
      [35, -56],
    ],
    ink,
    2.6,
  );
  line(
    pen,
    [
      [0, -61],
      [34, -54],
    ],
    ink,
    0.6,
  );
  line(
    pen,
    [
      [0, -61],
      [-31, -53],
    ],
    ink,
    0.6,
  );
  line(
    pen,
    [
      [30, -15],
      [46, 2],
    ],
    ink,
    0.6,
  );
  pennant(pen, 0, -66, 14, look);
  line(
    pen,
    [
      [0, -60],
      [0, -67],
    ],
    ink,
    1.4,
  );
  pen.restore();
}

/** The high curled stern, the stem, and the bronze beak that rams. */
function posts(pen: Pen, colour: string): void {
  // The stern ornament: three plumes that curl forward.
  for (const [lift, reach] of [
    [0, 0],
    [8, 3],
    [-7, 4],
  ] as const) {
    pen.beginPath();
    pen.moveTo(-52, -28);
    pen.bezierCurveTo(-66, -38, -68 + reach * 0.4, -52 - lift, -54 + reach, -54 - lift);
    pen.quadraticCurveTo(-46 + reach, -54 - lift, -47 + reach, -47 - lift);
    pen.stroke(colour, lift === 0 ? 4 : 2.4);
  }
  pen.beginPath();
  pen.moveTo(50, -24);
  pen.quadraticCurveTo(62, -32, 57, -43);
  pen.quadraticCurveTo(52, -46, 50, -40);
  pen.stroke(colour, 4);
}

function hull(pen: Pen, { look }: Voyage): void {
  const { ink, cut, mid, paper } = look.tones;
  pen.sprite(
    `boat galley hull ${look.tones.ink}`,
    { left: -72, top: -62, width: 146, height: 66 },
    look.detail,
    (sheet) => {
      posts(sheet, ink);
      outline(
        sheet,
        [
          [-60, -34],
          [-44, -23],
          [0, -20],
          [42, -23],
          [55, -31],
          [57, -12],
          [72, -5],
          [55, -3],
          [44, 0],
          [-38, 0],
          [-52, -10],
        ],
        0.4,
        11,
      );
      sheet.fill(ink);
      cuts(sheet, cut, [
        [-50, -18, 50, 1, 0.07],
        [0, -15, 52, 1, -0.07],
        [56, -5, 14, 0.8, 0],
      ]);
      cuts(sheet, mid, [
        [-44, -6, 46, 0.8, 0.03],
        [2, -5, 46, 0.8, -0.02],
      ]);
      // Shields hung over the side.
      for (let index = 0; index < 9; index += 1) {
        const x = -36 + index * 9.2;
        dot(sheet, x, -20.5, 4.6, ink);
        ring(sheet, x, -20.5, 3.3, 0.9, paper);
        dot(sheet, x, -20.5, 1, paper);
      }
      // The eye that looks where she goes.
      blob(
        sheet,
        [
          [41, -14],
          [47, -18],
          [54, -15],
          [47, -11],
        ],
        paper,
      );
      dot(sheet, 48.5, -14.6, 2.1, ink);
      curve(
        sheet,
        [
          [39, -19],
          [47, -21],
          [55, -18],
        ],
        false,
      );
      sheet.stroke(paper, 0.9);
    },
  );
}

export const galley: Ship = {
  draw: (pen, voyage) => {
    const { ink, mid, cut } = voyage.look.tones;
    oars(pen, voyage, 0.5, mid, null);
    rig(pen, voyage);
    hull(pen, voyage);
    oars(pen, voyage, 0, ink, cut);
  },
  breakAt: 6,
  fires: [
    { x: -24, y: -24, width: 26, height: 42, seed: 4 },
    { x: 30, y: -24, width: 20, height: 34, seed: 1 },
    { x: 2, y: -42, width: 18, height: 30, seed: 13 },
  ],
};
