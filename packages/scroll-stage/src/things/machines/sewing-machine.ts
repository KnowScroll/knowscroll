import { line, shape, type Spot } from '../../pen/marks.js';
import type { Pen } from '../../pen/pen.js';
import { INK, PAPER, WARM, YELLOW_RGB } from '../../pen/tones.js';
import { cord, piece, round, stuffOf } from '../kit.js';
import type { DrawThing } from '../look.js';
import { bar } from './linkage.js';
import { BED, handWheel, head, stand } from './sewing-body.js';

const NEEDLE = -56;

/** The cloth going under the foot from right to left, with the seam it leaves behind. */
function cloth(pen: Pen, fed: number): void {
  const spots: readonly Spot[] = [
    [-24, BED - 4],
    [-44, BED - 3.4],
    [-72, BED - 4.6],
    [-83, BED - 2],
    [-86, -10],
    [-80, -5],
    [-74, -14],
    [-70, BED + 4],
    [-42, BED + 1],
    [-22, BED],
  ];
  shape(pen, spots, PAPER, 0.4);
  line(pen, [...spots, spots[0]!], INK, 1.1);
  cord(
    pen,
    [
      [-82, -24],
      [-80, -14],
      [-81, -8],
    ],
    WARM[1],
    1,
  );
  for (let stitch = 0; stitch < 7; stitch += 1) {
    const x = NEEDLE - 3 - ((stitch * 4.4 + fed) % 30);
    if (x > -84)
      line(
        pen,
        [
          [x, BED - 1.8],
          [x - 2.2, BED - 1.8],
        ],
        INK,
        1.1,
      );
  }
}

/** A sewing machine: still, or stitching, with needle, lever and wheel moving as one. */
export const sewingMachine: DrawThing = (pen, look) => {
  const stuff = stuffOf(look);
  const working = look.is('working');
  if (look.thread) pen.glow(0, -60, 110, YELLOW_RGB, 0.3);
  // One turn of the wheel is one stitch: down and up of the needle, and one swing of the take-up lever.
  const turn = look.time * 8 * working;
  const dip = ((1 - Math.cos(turn)) / 2) * 11;
  stand(pen, stuff);
  handWheel(pen, turn + 0.5, stuff);
  head(pen, stuff);
  // The spool on its pin.
  line(
    pen,
    [
      [14, -104],
      [14, -122],
    ],
    INK,
    2,
  );
  round(
    pen,
    [
      [7, -107],
      [21, -107],
      [18, -113],
      [21, -119],
      [7, -119],
      [10, -113],
    ],
    stuff,
  );
  for (const y of [-110, -113, -116])
    line(
      pen,
      [
        [10, y],
        [18, y - 0.6],
      ],
      stuff.cut,
      0.7,
    );
  cloth(pen, look.time * 5.6 * working);
  // Take-up lever, needle bar, presser foot and the needle itself.
  const lever: Spot = [-72, -86 + Math.sin(turn) * 7];
  bar(pen, [-62, -86], lever, 2.6, stuff);
  line(
    pen,
    [
      [NEEDLE, -58],
      [NEEDLE, -50 + dip],
    ],
    INK,
    3.6,
  );
  piece(
    pen,
    [
      [NEEDLE - 3, -52 + dip],
      [NEEDLE + 3, -52 + dip],
      [NEEDLE + 3, -47 + dip],
      [NEEDLE - 3, -47 + dip],
    ],
    stuff,
    0.1,
  );
  line(
    pen,
    [
      [NEEDLE, -47 + dip],
      [NEEDLE, -39 + dip],
    ],
    INK,
    1.8,
  );
  line(
    pen,
    [
      [NEEDLE + 0.4, -46 + dip],
      [NEEDLE + 0.4, -41 + dip],
    ],
    PAPER,
    0.5,
  );
  line(
    pen,
    [
      [NEEDLE + 8, -58],
      [NEEDLE + 8, BED - 5],
    ],
    INK,
    2.4,
  );
  line(
    pen,
    [
      [NEEDLE - 4, BED - 5],
      [NEEDLE + 10, BED - 5],
    ],
    INK,
    2.6,
  );
  // The thread: from the spool, over the arm, through the lever and down into the needle.
  const thread = stuff.thread ? stuff.body : INK;
  const run: readonly Spot[] = [
    [10, -116],
    [-30, -110],
    lever,
    [-64, -64],
    [NEEDLE - 1, -48 + dip],
    [NEEDLE, -39 + dip],
  ];
  if (stuff.thread) line(pen, run, INK, 2.4);
  line(pen, run, thread, 1.1);
};
