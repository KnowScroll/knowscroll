import { fitLetters } from '@knowscroll/scroll-model/stage';
import { blob, box, dot, line, shape } from '../../pen/marks.js';
import type { Pen } from '../../pen/pen.js';
import { CREAM, YELLOW } from '../../pen/tones.js';
import type { Look } from '../look.js';
import { segment } from '../segment.js';
import { driverHead } from './road.js';
import { tyre } from './tyre.js';

/** The square box behind: taller than the cab, with a door that rolls up at the back and the owner's name on its side. */
function cargo(pen: Pen, look: Look): void {
  const { ink, paper, mid, cut } = look.tones;
  box(pen, -73, -72, 96, 54, ink, 0.25);
  box(pen, -66, -67, 85, 43, paper, 0.2);
  // The slats of the back door, seen edge on.
  for (let slat = -64; slat < -24; slat += 5) segment(pen, [-72, slat], [-68, slat], cut, 0.8);
  segment(pen, [-74, -20], [-66, -20], ink, 3);
  dot(pen, -71.6, -28, 1.7, CREAM);
  if (look.sign !== '') {
    pen.text(look.sign, -23.5, -40, {
      size: fitLetters(look.sign, 76, 21),
      colour: ink,
      align: 'center',
      face: 'display',
    });
  } else {
    segment(pen, [-66, -46], [19, -46], ink, 6);
    segment(pen, [-66, -37], [19, -37], mid, 2.4);
  }
  for (const x of [-69.4, 21]) segment(pen, [x, -70], [x, -20], cut, 0.7);
}

/** The small cab: a short sloping nose, one big window and a door. */
function cab(pen: Pen, going: number, look: Look): void {
  const { ink, cut, paper } = look.tones;
  blob(
    pen,
    [
      [24, -14],
      [24, -52],
      [30, -56],
      [50, -56],
      [58, -50],
      [65, -36],
      [73, -32],
      [74.6, -22],
      [74, -14],
      [60, -12],
      [36, -12],
    ],
    ink,
  );
  shape(
    pen,
    [
      [35, -51],
      [49, -51],
      [55.6, -46],
      [61, -35],
      [35, -35],
    ],
    paper,
    0.2,
  );
  if (going > 0.5) driverHead(pen, 45, -42, look);
  line(
    pen,
    [
      [33, -53],
      [33, -17],
      [60, -17],
      [62, -33],
    ],
    cut,
    0.8,
  );
  segment(pen, [36, -30], [41, -30], paper, 1.3);
  shape(
    pen,
    [
      [68, -30],
      [73.4, -29],
      [73.8, -25.6],
      [68, -26],
    ],
    look.thread ? YELLOW : CREAM,
    0,
  );
  segment(pen, [61, -38], [66, -41], ink, 1.6);
  box(pen, 64, -44, 3.4, 7, ink);
}

/** A box van: what brings parcels and moves furniture today. */
export function boxVan(pen: Pen, going: number, run: number, look: Look): void {
  const { ink } = look.tones;
  pen.save();
  pen.translate(0, Math.sin(look.time * 12) * 0.45 * going);
  box(pen, -62, -22, 118, 8, ink, 0.2);
  cargo(pen, look);
  cab(pen, going, look);
  pen.restore();
  for (const x of [-46, 52]) tyre(pen, { x, y: -11, radius: 11, turn: run / 11 }, look.tones);
}
