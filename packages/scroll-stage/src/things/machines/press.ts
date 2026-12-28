import { cuts, dot, line, shape, type Spot } from '../../pen/marks.js';
import { ease, mix } from '../../pen/numbers.js';
import type { Pen } from '../../pen/pen.js';
import { INK, PAPER, WARM } from '../../pen/tones.js';
import { sweeps } from '../carve.js';
import { faded, piece, round, stuffOf, type Stuff } from '../kit.js';
import type { DrawThing } from '../look.js';
import { bar, pin } from './linkage.js';

/** The top of the bed, where the platen comes down. */
const BED = -64;
/** The two links of the toggle are each this long. */
const LINK = 17;

interface Stroke {
  /** How far the bed is run out to the left. */
  readonly out: number;
  /** How far the lever is pulled: 0 let go, 1 home. */
  readonly pull: number;
  /** Whether the sheet on the bed has been printed. */
  readonly printed: boolean;
}

/** One sheet: run the bed in under the platen, pull the lever, let go, run the bed out and there it is, printed. */
function strokeAt(time: number, working: number): Stroke {
  const part = (time * 0.42 + 0.5) % 1;
  const out = 1 - ease(0, 0.28, part) + ease(0.72, 0.96, part);
  return {
    out: mix(1, out, working),
    pull: (ease(0.3, 0.48, part) - ease(0.56, 0.7, part)) * working,
    printed: working < 0.5 || part > 0.5,
  };
}

/** The iron staple of the press: two heavy legs on their feet and the head across them, with its ornament. */
function frame(pen: Pen, stuff: Stuff): void {
  const { cut } = stuff;
  for (const side of [-1, 1]) {
    round(
      pen,
      [
        [side * 26, -44],
        [side * 30, -90],
        [side * 29, -124],
        [side * 41, -124],
        [side * 40, -90],
        [side * 42, -44],
        [side * 52, -8],
        [side * 62, 0],
        [side * 34, 0],
        [side * 36, -10],
      ],
      stuff,
    );
    sweeps(pen, cut, [[[side * 37, -114], [side * 35, -86], [side * 37, -52], 1]]);
  }
  piece(
    pen,
    [
      [-44, -138],
      [44, -138],
      [42, -122],
      [-42, -122],
    ],
    stuff,
    0.2,
  );
  round(
    pen,
    [
      [-30, -137],
      [-18, -146],
      [-6, -144],
      [0, -150],
      [6, -144],
      [18, -146],
      [30, -137],
    ],
    stuff,
  );
  dot(pen, 0, -147, 2.6, cut);
  cuts(pen, cut, [
    [-36, -131, 28, 0.7],
    [8, -130.6, 28, 0.7],
    [-34, -126.4, 68, 0.4],
  ]);
}

/** The bed on its rails: the slab of stone, the type locked up on it and the sheet of paper over that. */
function bed(pen: Pen, { out, printed }: Stroke, stuff: Stuff): void {
  const x = -out * 40;
  // The rails run out to the left on their own leg.
  piece(
    pen,
    [
      [-70, -48],
      [30, -48],
      [30, -43],
      [-70, -43],
    ],
    stuff,
    0.2,
  );
  piece(
    pen,
    [
      [-66, -43],
      [-60, -43],
      [-58, 0],
      [-68, 0],
    ],
    stuff,
    0.2,
  );
  piece(
    pen,
    [
      [x - 26, -58],
      [x + 26, -58],
      [x + 26, -48],
      [x - 26, -48],
    ],
    stuff,
    0.1,
  );
  for (const wheel of [-18, 18]) dot(pen, x + wheel, -48, 2.4, stuff.thread ? stuff.mid : INK);
  // The sheet, seen at a slant.
  const sheet: readonly Spot[] = [
    [x - 21, BED],
    [x + 21, BED],
    [x + 25, -58],
    [x - 25, -58],
  ];
  shape(pen, sheet, PAPER, 0.1);
  line(pen, [...sheet, sheet[0]!], INK, 1);
  faded(pen, printed ? 1 : 0, () => {
    line(
      pen,
      [
        [x - 14, BED + 1.8],
        [x + 14, BED + 1.8],
      ],
      INK,
      2,
    );
    for (const [row, half] of [
      [3.8, 19],
      [5.4, 20],
    ] as const)
      line(
        pen,
        [
          [x - half, BED + row],
          [x + half, BED + row],
        ],
        INK,
        0.8,
        [4, 1.2],
      );
  });
}

/** The platen and the toggle that forces it down: as the lever straightens the knee, the two links lengthen. */
function toggle(pen: Pen, pull: number, stuff: Stuff): void {
  const top: Spot = [0, -121];
  const aside = mix(15, 1.4, pull);
  const drop = Math.sqrt(LINK * LINK - aside * aside);
  const knee: Spot = [aside, top[1] + drop];
  const foot: Spot = [0, top[1] + drop * 2];
  const face = foot[1] + 24;
  // The lever pivots on the right leg; its short end pushes the knee, its long one comes toward the printer.
  const pivot: Spot = [34, -102];
  const swing = mix(-0.5, 0.62, pull);
  const handle: Spot = [pivot[0] + Math.cos(swing) * 30, pivot[1] + Math.sin(swing) * 30];
  bar(pen, knee, pivot, 3.4, stuff);
  bar(pen, top, knee, 6, stuff);
  bar(pen, knee, foot, 6, stuff);
  // The piston and the platen under it, kept level by its guides.
  piece(
    pen,
    [
      [-6, foot[1]],
      [6, foot[1]],
      [7, face - 8],
      [-7, face - 8],
    ],
    stuff,
    0.1,
  );
  piece(
    pen,
    [
      [-25, face - 9],
      [25, face - 9],
      [26, face],
      [-26, face],
    ],
    stuff,
    0.15,
  );
  line(
    pen,
    [
      [-23, face - 3],
      [23, face - 3],
    ],
    stuff.cut,
    0.8,
  );
  pin(pen, top, 3.6, stuff);
  bar(pen, pivot, handle, 4.6, stuff);
  line(pen, [handle, [handle[0] + Math.cos(swing) * 10, handle[1] + Math.sin(swing) * 10]], INK, 7);
  line(
    pen,
    [
      [handle[0] + 2, handle[1] - 1.6],
      [handle[0] + Math.cos(swing) * 8, handle[1] + Math.sin(swing) * 8 - 2],
    ],
    PAPER,
    0.8,
  );
}

/** A hand press: still, with a fresh sheet run out, or working one sheet after another. */
export const press: DrawThing = (pen, look) => {
  const stuff = stuffOf(look);
  const stroke = strokeAt(look.time, look.is('working'));
  frame(pen, stuff);
  toggle(pen, stroke.pull, stuff);
  bed(pen, stroke, stuff);
  // The pile of printed sheets on the floor beside it.
  const done = 7 + Math.floor((look.time * 0.42 + 0.5) % 6) * look.is('working');
  for (let sheet = 0; sheet < done; sheet += 1) {
    const slip = ((sheet * 7) % 5) - 2;
    line(
      pen,
      [
        [44 + slip, -1.6 - sheet * 2.2],
        [68 + slip, -1.6 - sheet * 2.2],
      ],
      INK,
      2.4,
    );
    line(
      pen,
      [
        [45 + slip, -1.6 - sheet * 2.2],
        [67 + slip, -1.6 - sheet * 2.2],
      ],
      sheet % 4 === 3 ? WARM[1] : PAPER,
      1.1,
    );
  }
};
