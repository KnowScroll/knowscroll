import { curve, line, type Spot } from '../../pen/marks.js';
import { chance } from '../../pen/numbers.js';
import type { Pen } from '../../pen/pen.js';
import { FLESH, PAPER, RUST, WARM } from '../../pen/tones.js';
import type { DrawThing, Look } from '../look.js';
import { taper } from '../animals/tail.js';
import { segment } from '../segment.js';

/** The lung on the viewer's left, which has three lobes. */
const RIGHT: readonly Spot[] = [
  [-10, -100],
  [-24, -108],
  [-40, -96],
  [-52, -70],
  [-58, -40],
  [-56, -16],
  [-46, -10],
  [-32, -18],
  [-14, -20],
  [-8, -34],
  [-10, -56],
  [-7, -82],
];
/** The other has two, and a notch where the heart lies. */
const LEFT: readonly Spot[] = [
  [10, -100],
  [24, -108],
  [40, -96],
  [52, -70],
  [58, -40],
  [56, -16],
  [46, -10],
  [32, -18],
  [20, -16],
  [28, -32],
  [26, -46],
  [9, -56],
  [7, -82],
];

/** A tube of the airway and the twigs that come off it. */
function bronchus(
  pen: Pen,
  from: Spot,
  angle: number,
  long: number,
  width: number,
  seed: number,
  colour: string,
): void {
  const to: Spot = [from[0] + Math.cos(angle) * long, from[1] + Math.sin(angle) * long];
  const bend: Spot = [
    (from[0] + to[0]) / 2 + (chance(seed) - 0.5) * 7,
    (from[1] + to[1]) / 2 + (chance(seed + 1) - 0.5) * 7,
  ];
  taper(pen, { from, bend, to, start: width, end: width * 0.62 }, colour);
  if (width < 1.7) return;
  bronchus(pen, to, angle - 0.55 - chance(seed + 2) * 0.3, long * 0.76, width * 0.62, seed * 2 + 1, colour);
  bronchus(pen, to, angle + 0.55 + chance(seed + 3) * 0.3, long * 0.76, width * 0.62, seed * 2 + 5, colour);
}

function airways(pen: Pen, side: -1 | 1, still: number, look: Look): void {
  const { tones } = look;
  const { ink } = tones;
  // The clefts between the lobes.
  const clefts: readonly (readonly Spot[])[] =
    side < 0
      ? [
          [
            [-62, -66],
            [-40, -62],
            [-10, -66],
          ],
          [
            [-62, -30],
            [-38, -44],
            [-8, -48],
          ],
        ]
      : [
          [
            [62, -58],
            [40, -44],
            [22, -30],
          ],
        ];
  for (const cleft of clefts) {
    curve(pen, cleft, false);
    pen.stroke(ink, 1.8);
  }
  bronchus(
    pen,
    [side * 9, -74],
    side < 0 ? Math.PI - 0.55 : 0.55,
    17,
    5.4,
    side < 0 ? 3 : 8,
    still > 0.5 ? WARM[3] : RUST,
  );
  bronchus(
    pen,
    [side * 9, -74],
    side < 0 ? Math.PI - 1.3 : 1.3,
    19,
    4.4,
    side < 0 ? 13 : 21,
    still > 0.5 ? WARM[3] : RUST,
  );
}

function shading(pen: Pen, side: -1 | 1, look: Look): void {
  const { tones } = look;
  const { ink, paper } = tones;
  // Shading round the outer edge.
  for (let row = 0; row < 11; row += 1) {
    const y = -92 + row * 7.6;
    pen.beginPath();
    pen.moveTo(side * 62, y);
    pen.quadraticCurveTo(side * 48, y + 4, side * (40 - chance(row) * 6), y + 10);
    pen.stroke(ink, 0.9);
  }
  curve(
    pen,
    [
      [side * 19, -98],
      [side * 33, -93],
      [side * 43, -78],
    ],
    false,
  );
  pen.stroke(paper, 1.4);
}

function lobe(pen: Pen, outline: readonly Spot[], side: -1 | 1, still: number, look: Look): void {
  const { tones } = look;
  const { ink } = tones;
  curve(pen, outline);
  pen.stroke(ink, 2.8);
  pen.fill(still > 0.5 ? WARM[1] : FLESH);
  pen.save();
  curve(pen, outline);
  pen.clip();
  airways(pen, side, still, look);
  shading(pen, side, look);
  pen.restore();
}

/** The windpipe with its rings, parting into two. */
function windpipe(pen: Pen, { tones }: Look): void {
  const { ink, paper } = tones;
  for (const side of [-1, 1]) {
    segment(pen, [0, -86], [side * 11, -73], ink, 8.4);
    segment(pen, [0, -86], [side * 11, -73], paper, 5.4);
  }
  segment(pen, [0, -124], [0, -86], ink, 11.4);
  segment(pen, [0, -124], [0, -86], paper, 8.4);
  for (let ringAt = 0; ringAt < 8; ringAt += 1)
    segment(pen, [-4.4, -121 + ringAt * 4.6], [4.4, -121 + ringAt * 4.6], ink, 1.6);
}

/** The air going in and out above, as long as they breathe. */
function breath(pen: Pen, amount: number, full: number, { tones, time }: Look): void {
  if (amount < 0.02) return;
  pen.save();
  pen.fade(amount);
  const rising = Math.cos(time * 1.9) < 0 ? 1 : -1;
  for (const side of [-1, 1]) {
    pen.beginPath();
    pen.moveTo(side * 8, -126);
    pen.bezierCurveTo(side * 16, -130, side * 16, -116, side * (23 + full * 4), -122);
    pen.stroke(tones.ink, 1.7);
    const tip: Spot = rising > 0 ? [side * (23 + full * 4), -122] : [side * 8, -126];
    const back = rising > 0 ? -side : side;
    line(pen, [[tip[0] + back * 5, tip[1] - 3.4], tip, [tip[0] + back * 4, tip[1] + 3.6]], tones.ink, 1.5);
  }
  pen.restore();
}

/** A pair of lungs: filling and emptying, or still. */
export const lungs: DrawThing = (pen, look) => {
  const still = look.is('still');
  const full = (0.5 + 0.5 * Math.sin(look.time * 1.9 + 1.2)) * (1 - still);
  pen.save();
  pen.translate(0, -100);
  pen.scale(0.93 + full * 0.07 + still * 0.03, 0.95 + full * 0.05 + still * 0.02);
  pen.translate(0, 100);
  lobe(pen, RIGHT, -1, still, look);
  lobe(pen, LEFT, 1, still, look);
  pen.restore();
  windpipe(pen, look);
  breath(pen, 1 - still, full, look);
  if (still > 0.02) {
    // A cool cast over them when no air moves.
    pen.save();
    pen.fade(still * 0.25);
    curve(pen, RIGHT);
    pen.fill(PAPER);
    curve(pen, LEFT);
    pen.fill(PAPER);
    pen.restore();
  }
};
