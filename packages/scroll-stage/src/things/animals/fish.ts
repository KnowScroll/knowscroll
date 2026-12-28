import { blob, cuts, dot, type Spot } from '../../pen/marks.js';
import { chance } from '../../pen/numbers.js';
import type { Pen } from '../../pen/pen.js';
import { herd } from '../herd.js';
import type { DrawThing, Look } from '../look.js';
import { segment } from '../segment.js';

function tailAndFins(pen: Pen, sway: number, look: Look): void {
  const { ink, cut } = look.tones;
  const tailX = -22 - Math.abs(sway) * -0.8;
  const tail: Spot[] = [
    [-11, -1.6 + sway * 0.4],
    [tailX, -10 + sway],
    [tailX + 4.6, sway],
    [tailX, 10 + sway],
    [-11, 2.4 + sway * 0.4],
  ];
  blob(pen, tail, ink);
  pen.stroke(cut, 0.8);
  for (const tip of [-6, -2, 2, 6]) segment(pen, [-13, sway * 0.5], [tailX + 3, tip + sway], cut, 0.45);
  // The fins of back and belly.
  blob(
    pen,
    [
      [-4, -7],
      [-2, -11.6],
      [7, -11],
      [9, -7],
    ],
    ink,
  );
  blob(
    pen,
    [
      [-3, 6],
      [-6, 10.6],
      [1, 9.6],
      [4, 7],
    ],
    ink,
  );
}

function flank(pen: Pen, sway: number, look: Look): void {
  const { ink, cut, paper } = look.tones;
  blob(
    pen,
    [
      [-12.6, -2.2 + sway * 0.4],
      [-4, -7.6],
      [7, -8.8],
      [17, -6],
      [23.4, 0],
      [18, 4.6],
      [8, 7.6],
      [-3, 7],
      [-12.6, 2.8 + sway * 0.4],
    ],
    ink,
  );
  pen.stroke(cut, 0.9);
  // Pale belly, gill and rows of scales.
  blob(
    pen,
    [
      [-10, 2],
      [-2, 1.6],
      [9, 2.8],
      [21, 2],
      [15, 5.8],
      [6, 7],
      [-3, 6],
    ],
    paper,
  );
  pen.beginPath();
  pen.arc(9.6, -0.4, 7.4, -1.15, 1.15);
  pen.stroke(cut, 0.9);
  for (let scale = 0; scale < 14; scale += 1) {
    const column = Math.floor(scale / 2);
    pen.beginPath();
    pen.arc(10 - column * 3.4 + (scale % 2) * 1.6, -3.6 + (scale % 2) * 3.4, 2.4, 1.9, 4.3);
    pen.stroke(cut, 0.55);
  }
}

function faceAndFin(pen: Pen, going: number, look: Look): void {
  const { ink, cut, mid, paper } = look.tones;
  dot(pen, 16.4, -2, 2.3, paper);
  dot(pen, 16.9, -2, 1.2, ink);
  segment(pen, [23, 1], [19.4, 1.8 + (1 - going) * Math.max(0, Math.sin(look.time * 2.4))], cut, 0.7);
  blob(
    pen,
    [
      [6, 1],
      [1 - going * 2, 4.4 - going],
      [1, 6.6 - going * 2],
      [6, 3.6],
    ],
    mid,
  );
  cuts(pen, mid, [[-6, -6, 14, 0.5, -0.14]]);
}

/** One fish about its own middle, nose to the right. `sway` swings the tail. */
function fishOne(pen: Pen, sway: number, going: number, look: Look): void {
  tailAndFins(pen, sway, look);
  flank(pen, sway, look);
  faceAndFin(pen, going, look);
}

/** A fish, or a shoal: swimming with a beating tail, or hanging still in the water. */
export const fish: DrawThing = (pen, look) => {
  const going = 1 - look.is('still');
  herd(pen, look.count, { width: 48, height: 24, one: [47, 22], strew: 0.7 }, ({ index }) => {
    const phase = index > 0 ? chance(index) * 6 : look.seed;
    const sway = Math.sin(look.time * 7 + phase) * 2.6 * going;
    pen.save();
    pen.translate(0, -11 + Math.sin(look.time * 1.3 + phase) * 0.5);
    fishOne(pen, sway, going, look);
    pen.restore();
  });
};
