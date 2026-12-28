import { blob, box, cuts, dot, line, shape, type Spot } from '../../pen/marks.js';
import { chance, TAU } from '../../pen/numbers.js';
import { INK, PAPER, WARM, YELLOW } from '../../pen/tones.js';
import { sweeps } from '../carve.js';
import { faded, piece, stuffOf, threadGlow } from '../kit.js';
import type { DrawThing } from '../look.js';

const MIDDLE = -43;
const RADIUS = 25;

/** A glass globe with a small house and a fir inside, on a turned wooden foot; snowing, it has just been shaken. */
export const snowGlobe: DrawThing = (pen, look) => {
  const stuff = stuffOf(look);
  const { cut } = stuff;
  const snowing = look.is('snowing');
  threadGlow(pen, stuff, 0, MIDDLE, 48);
  piece(
    pen,
    [
      [-19, -22],
      [19, -22],
      [24, -6],
      [27, -5],
      [27, 0],
      [-27, 0],
      [-27, -5],
      [-24, -6],
    ],
    stuff,
    0.2,
  );
  line(
    pen,
    [
      [-23, -9],
      [23, -9],
    ],
    cut,
    0.9,
  );
  cuts(pen, cut, [
    [-20, -16, 16, 0.6],
    [6, -15, 13, 0.5],
    [-22, -2.4, 30, 0.45],
  ]);
  pen.beginPath();
  pen.arc(0, MIDDLE, RADIUS, 0, TAU);
  pen.fill(stuff.thread ? '#FFF0A0' : PAPER);
  pen.save();
  pen.beginPath();
  pen.arc(0, MIDDLE, RADIUS, 0, TAU);
  pen.clip();
  // The winter scene: a drift, the house with its lit window and the fir.
  const drift: readonly Spot[] = [
    [-30, -25],
    [-14, -30],
    [0, -28],
    [14, -31],
    [30, -25],
    [30, -10],
    [-30, -10],
  ];
  shape(pen, drift, WARM[0], 0.3);
  line(pen, drift.slice(0, 5), INK, 1);
  box(pen, -13, -40, 15, 12, INK, 0.2);
  shape(
    pen,
    [
      [-16, -39],
      [-5.5, -50],
      [5, -39],
    ],
    INK,
    0.2,
  );
  line(
    pen,
    [
      [-14.6, -40.4],
      [-5.5, -49.8],
      [3.6, -40.4],
    ],
    PAPER,
    1.6,
  );
  box(pen, -9, -36.6, 5, 4.6, stuff.thread ? YELLOW : PAPER, 0.1);
  for (const [y, half] of [
    [-30, 7.6],
    [-37, 6],
    [-44, 4],
  ] as const)
    shape(
      pen,
      [
        [12 - half, y],
        [12, y - 11],
        [12 + half, y],
      ],
      INK,
      0.3,
    );
  line(
    pen,
    [
      [12, -30],
      [12, -26],
    ],
    INK,
    2,
  );
  // The flakes: whirling while it snows, settled on the drift when still.
  for (let flake = 0; flake < 46; flake += 1) {
    const fall = (chance(flake) + look.time * (0.06 + chance(flake + 1) * 0.09)) % 1;
    const x = -23 + chance(flake + 2) * 46 + Math.sin(look.time * 1.3 + flake) * 3;
    const y = MIDDLE - RADIUS + fall * (RADIUS * 1.7);
    faded(pen, snowing, () => {
      dot(pen, x, y, 1.9, INK);
      dot(pen, x, y, 1.2, PAPER);
    });
  }
  pen.restore();
  pen.beginPath();
  pen.arc(0, MIDDLE, RADIUS, 0, TAU);
  pen.stroke(INK, 2.2);
  sweeps(pen, PAPER, [
    [[-20, -42], [-17.6, -57], [-4, -64.6], 2.4],
    [[20.6, -36], [19, -28], [13, -24], 1],
  ]);
  dot(pen, -18, -35, 1.3, PAPER);
  blob(
    pen,
    [
      [-9, -23],
      [0, -24.4],
      [9, -23],
      [0, -20],
    ],
    INK,
  );
  cuts(pen, WARM[2], [[-10, -21.6, 20, 0.6]]);
};
