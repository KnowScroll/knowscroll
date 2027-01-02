import { blob, box, cuts, dot, gouge, limb, line, outline } from '../../pen/marks.js';
import { chance } from '../../pen/numbers.js';
import type { Pen } from '../../pen/pen.js';
import { PAPER } from '../../pen/tones.js';
import { crewHead } from './crew.js';
import { paintName } from './name.js';
import { flagstaff, type Ship, type Voyage } from './ship.js';

/** At speed the bow lifts out of the water. */
const planing = (pen: Pen, moving: number): void => {
  pen.translate(-46, -4);
  pen.rotate(-0.075 * moving);
  pen.translate(46, 4);
};

function hull(pen: Pen, { look }: Voyage): void {
  const { ink, cut, mid, paper } = look.tones;
  pen.sprite(
    `boat speedboat hull ${look.sign} ${look.tones.ink}`,
    { left: -68, top: -30, width: 140, height: 34 },
    look.detail,
    (sheet) => {
      outline(
        sheet,
        [
          [-57, -19],
          [-12, -22],
          [28, -24],
          [70, -25],
          [56, -15],
          [40, -5],
          [14, 0],
          [-55, 0],
          [-59, -8],
        ],
        0.2,
        13,
      );
      sheet.fill(ink);
      // The long stripe that runs out to the point, and the hard chine under it.
      cuts(sheet, paper, [[-54, -13.6, 116, 1.9, -0.07]]);
      cuts(sheet, cut, [[-50, -20, 108, 0.8, -0.05]]);
      cuts(sheet, mid, [
        [-52, -6.4, 62, 0.9, 0],
        [8, -5.4, 40, 0.9, -0.35],
      ]);
      paintName(sheet, look.sign, -26, -2.6, 44, paper);
    },
  );
}

function driverAndScreen(pen: Pen, { look, wreck }: Voyage): void {
  const { ink, cut, paper } = look.tones;
  if (wreck < 0.4) {
    limb(pen, [-9, -20], [-2, -32], 11, 10, ink);
    limb(pen, [-3, -30], [8, -27], 4.5, 3, ink);
    crewHead(pen, [0, -38], 4.6, 1, 'cap', ink);
    cuts(pen, cut, [[-6, -28, 8, 0.6, -1.0]]);
  }
  pen.save();
  pen.translate(10, -23);
  pen.rotate(wreck * 0.6);
  blob(
    pen,
    [
      [0, 0],
      [3, -13],
      [6, -14],
      [20, -2],
      [18, 0],
    ],
    ink,
  );
  pen.beginPath();
  pen.moveTo(4, -3);
  pen.lineTo(5.6, -10.6);
  pen.lineTo(14.6, -3);
  pen.closePath();
  pen.fill(paper);
  line(
    pen,
    [
      [7, -3],
      [8.4, -8],
    ],
    ink,
    0.8,
  );
  pen.restore();
}

/** The motor on the stern, with its leg and screw in the water. */
function outboard(pen: Pen, { look, wreck }: Voyage): void {
  const { ink, cut } = look.tones;
  pen.save();
  pen.translate(-58, -18);
  pen.rotate(-wreck * 0.7);
  blob(
    pen,
    [
      [-9, -9],
      [-2, -12],
      [4, -9],
      [5, 1],
      [-9, 1],
    ],
    ink,
  );
  box(pen, -6, 0, 5, 17, ink, 0.1);
  line(
    pen,
    [
      [-8, 15],
      [1, 15],
    ],
    ink,
    2,
  );
  cuts(pen, cut, [
    [-7, -7, 9, 0.7, -0.15],
    [-7, -3.4, 10, 0.6],
  ]);
  pen.restore();
}

/** Water thrown up behind and at the bow. */
function spray(pen: Pen, { look, wreck }: Voyage): void {
  const speed = look.moving * (1 - wreck);
  if (speed < 0.05) return;
  pen.beginPath();
  for (let index = 0; index < 14; index += 1) {
    const age = (((look.time * 1.6 + chance(index)) % 1) + 1) % 1;
    const reach = (6 + age * 22) * speed;
    gouge(
      pen,
      -58 - reach * 0.4,
      -2 - chance(index + 4) * 6 * age,
      reach * 0.7,
      1.5 * (1 - age),
      3.35 + chance(index) * 0.35,
    );
  }
  gouge(pen, 48, -2, 20 * speed, 2.2 * speed, 3.5);
  gouge(pen, 46, -1, 26 * speed, 1.6 * speed, 3.25);
  pen.fill(PAPER);
  for (let drop = 0; drop < 9; drop += 1) {
    const age = (((look.time * 1.3 + chance(drop + 30)) % 1) + 1) % 1;
    const x = -62 - age * 9 - chance(drop) * 3;
    dot(pen, x, -6 - Math.sin(age * Math.PI) * 14 * chance(drop + 8), 1.1 * (1 - age) * speed, PAPER);
  }
}

export const speedboat: Ship = {
  draw: (pen, voyage) => {
    pen.save();
    planing(pen, voyage.look.moving * (1 - voyage.wreck));
    flagstaff(pen, -46, -19, 19, voyage.look);
    driverAndScreen(pen, voyage);
    outboard(pen, voyage);
    hull(pen, voyage);
    pen.restore();
  },
  air: spray,
  breakAt: -20,
  fires: [
    { x: -36, y: -20, width: 24, height: 40, seed: 6 },
    { x: 30, y: -23, width: 20, height: 30, seed: 3 },
  ],
};
