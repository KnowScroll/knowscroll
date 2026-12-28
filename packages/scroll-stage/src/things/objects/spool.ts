import { cuts, line, type Spot } from '../../pen/marks.js';
import type { Pen } from '../../pen/pen.js';
import { INK, PAPER, WARM } from '../../pen/tones.js';
import { sweeps } from '../carve.js';
import { cord, faded, piece, round, stuffOf, threadGlow, type Stuff } from '../kit.js';
import type { DrawThing } from '../look.js';

/** A wooden flange: a disc seen nearly edge on, with its turned rim. */
function flange(pen: Pen, y: number, cut: string): void {
  piece(
    pen,
    [
      [-19, y - 3.4],
      [19, y - 3.4],
      [21, y],
      [19, y + 3.4],
      [-19, y + 3.4],
      [-21, y],
    ],
    { body: INK, cut, mid: INK, light: cut, thread: false },
    0.15,
  );
  line(
    pen,
    [
      [-18, y - 1.6],
      [18, y - 1.6],
    ],
    cut,
    0.7,
  );
}

/** The wound thread: turn upon turn, which creep round as it pays out. */
function drawWinding(pen: Pen, stuff: Stuff, creep: number): void {
  round(
    pen,
    [
      [-13, -43],
      [0, -44],
      [13, -43],
      [15.6, -26],
      [13, -9],
      [0, -8],
      [-13, -9],
      [-15.6, -26],
    ],
    { ...stuff, body: stuff.thread ? stuff.body : INK },
  );
  const mark = stuff.thread ? INK : WARM[1];
  for (let turn = 0; turn < 12; turn += 1) {
    const y = -41 + ((turn * 2.7 + creep) % 32);
    const half = 13 + 2.4 * Math.sin(((y + 43) / 35) * Math.PI);
    cord(
      pen,
      [
        [-half + 0.6, y - 1.2],
        [-4, y + 0.8],
        [5, y + 1],
        [half - 0.6, y - 0.6],
      ],
      mark,
      0.55,
    );
  }
  sweeps(pen, PAPER, [[[-9.4, -38], [-11.6, -26], [-9.8, -13], 1.6]]);
}

/** A reel of thread standing on end. Unwinding, it turns and its end runs off across the table. */
export const spool: DrawThing = (pen, look) => {
  const stuff = stuffOf(look);
  const unwinding = look.is('unwinding');
  const colour = stuff.thread ? stuff.body : INK;
  threadGlow(pen, stuff, 0, -26, 42);
  flange(pen, -4, stuff.cut);
  drawWinding(pen, stuff, look.time * 9 * unwinding);
  flange(pen, -48, stuff.cut);
  cuts(pen, stuff.cut, [[-6, -49.6, 12, 0.6]]);
  // The end: tucked close while it is wound, run out in loops as it comes off.
  const still: readonly Spot[] = [
    [14, -30],
    [17, -20],
    [15, -12],
    [17, -7],
  ];
  if (unwinding < 0.999) faded(pen, 1 - unwinding, () => trail(pen, still, colour, stuff));
  if (unwinding > 0.001) {
    const wave = Math.sin(look.time * 3) * 1.6;
    faded(pen, unwinding, () =>
      trail(
        pen,
        [
          [13, -34],
          [20 + wave, -22],
          [18, -8 - wave],
          [8, -0.6],
          [-8, 0.6 + wave * 0.4],
          [-18, -1],
          [-22 - wave, -6],
        ],
        colour,
        stuff,
      ),
    );
  }
};

function trail(pen: Pen, spots: readonly Spot[], colour: string, stuff: Stuff): void {
  if (stuff.thread) cord(pen, spots, INK, 2.8);
  cord(pen, spots, colour, 1.4);
}
