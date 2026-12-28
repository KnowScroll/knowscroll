import { cuts, line, shape } from '../../pen/marks.js';
import { ease, mix } from '../../pen/numbers.js';
import type { Pen } from '../../pen/pen.js';
import { INK, PAPER, WARM } from '../../pen/tones.js';
import { cord, piece, stuffOf, type Stuff } from '../kit.js';
import type { DrawThing } from '../look.js';
import { frame, roller } from './loom-frame.js';

/** The top of the woven cloth, where each new thread is beaten home. */
const FELL = -62;

/** What each part of the loom is doing at one moment of its round: one pass of the shuttle and one beat. */
interface Moment {
  /** The shuttle, across the loom. */
  readonly shuttle: number;
  /** Which way the two sets of warp threads stand: 1 or -1, changing over between passes. */
  readonly shed: number;
  /** The reed: 0 lifted back, 1 struck home against the cloth. */
  readonly beat: number;
}

/** The shuttle flies, the reed comes down behind it, the sheds change over, and the shuttle flies back. */
function momentAt(time: number, working: number): Moment {
  const rounds = time * 0.9 * working + 0.3;
  const pass = Math.floor(rounds);
  const part = rounds - pass;
  const way = pass % 2 === 0 ? 1 : -1;
  const flight = ease(0, 0.56, part);
  return {
    shuttle: mix(-60, 60, way > 0 ? flight : 1 - flight) * working + 30 * (1 - working),
    shed: mix(way, -way, ease(0.84, 1, part)) * working,
    beat: Math.sin(ease(0.6, 0.82, part) * Math.PI) * working,
  };
}

/** The cloth already woven, with its bands, which grows from the cloth beam up to the fell. */
function woven(pen: Pen, stuff: Stuff, drift: number): void {
  shape(
    pen,
    [
      [-66, FELL],
      [66, FELL],
      [67, -34],
      [-67, -34],
    ],
    stuff.thread ? stuff.body : PAPER,
    0.2,
  );
  for (let row = 0; row < 7; row += 1) {
    const y = FELL + 3 + ((row * 4.4 + drift) % 28);
    const band = row % 4;
    line(
      pen,
      [
        [-65, y],
        [65, y],
      ],
      band === 0 ? INK : WARM[band === 2 ? 2 : 0],
      band === 0 ? 2.6 : 1.4,
    );
  }
  for (let x = -60; x <= 60; x += 12)
    line(
      pen,
      [
        [x, FELL + 2],
        [x, -36],
      ],
      WARM[1],
      0.5,
    );
  line(
    pen,
    [
      [-66, FELL],
      [66, FELL],
      [67, -34],
      [-67, -34],
      [-66, FELL],
    ],
    INK,
    1.2,
  );
}

/** The warp: every other thread pulled forward by one heddle bar and the rest back by the other. */
function warp(pen: Pen, shed: number): void {
  for (let index = 0; index <= 32; index += 1) {
    const x = -64 + index * 4;
    const forward = index % 2 === 0 ? shed : -shed;
    line(
      pen,
      [
        [x, -130],
        [x + forward * 1.6, -98 + forward * 6],
        [x, FELL],
      ],
      forward > 0 ? INK : WARM[2],
      forward > 0 ? 1.3 : 0.9,
    );
  }
}

/** A hand loom seen from the weaver's side: warp, heddles, shuttle, reed and treadles, all working in turn. */
export const loom: DrawThing = (pen, look) => {
  const stuff = stuffOf(look);
  const working = look.is('working');
  const { shuttle, shed, beat } = momentAt(look.time, working);
  const rounds = look.time * 0.9 * working;
  frame(pen, stuff);
  warp(pen, shed);
  roller(pen, -132, 7, rounds * 2.2, stuff);
  woven(pen, stuff, 28 - ((rounds * 4.4) % 28));
  roller(pen, -32, 8, rounds * 2.2, stuff);
  // The two heddle bars, hung by cords from the top and pulled down by the treadles.
  for (const [index, side] of [1, -1].entries()) {
    const y = -98 + index * 9 - 4 + shed * side * 6;
    for (const x of [-69 + index * 4, 69 - index * 4]) {
      line(
        pen,
        [
          [x, -142],
          [x, y],
        ],
        INK,
        1,
      );
      line(
        pen,
        [
          [x, y],
          [x * 0.96, -14 + shed * side * 4],
        ],
        INK,
        0.9,
      );
    }
    piece(
      pen,
      [
        [-71, y - 2],
        [71, y - 2],
        [71, y + 2],
        [-71, y + 2],
      ],
      stuff,
      0.2,
    );
    // The treadle it is tied to.
    const foot = side * 20;
    piece(
      pen,
      [
        [foot - 8, -12 + shed * side * 4],
        [foot + 8, -12 + shed * side * 4],
        [foot + 11, -4 + shed * side * 2],
        [foot - 11, -4 + shed * side * 2],
      ],
      stuff,
      0.2,
    );
  }
  // The shuttle with the weft it trails behind it.
  const weft = stuff.thread ? stuff.body : INK;
  const tail = shuttle > 0 ? -66 : 66;
  if (stuff.thread)
    line(
      pen,
      [
        [tail, FELL - 1],
        [shuttle, -71],
      ],
      INK,
      2.6,
    );
  line(
    pen,
    [
      [tail, FELL - 1],
      [shuttle, -71],
    ],
    weft,
    1.3,
  );
  piece(
    pen,
    [
      [shuttle - 15, -71],
      [shuttle - 7, -76],
      [shuttle + 7, -76],
      [shuttle + 15, -71],
      [shuttle + 7, -66],
      [shuttle - 7, -66],
    ],
    stuff,
    0.1,
  );
  shape(
    pen,
    [
      [shuttle - 6, -73.4],
      [shuttle + 6, -73.4],
      [shuttle + 6, -69],
      [shuttle - 6, -69],
    ],
    PAPER,
    0.1,
  );
  for (const x of [-3, 0, 3])
    line(
      pen,
      [
        [shuttle + x, -73],
        [shuttle + x - 1, -69.4],
      ],
      weft,
      1.4,
    );
  // The reed swings down from its pivots on the posts and strikes the new thread home.
  const reed = mix(-86, FELL - 4, beat);
  for (const side of [-1, 1])
    cord(
      pen,
      [
        [side * 75, -120],
        [side * 72, (reed - 120) / 2],
        [side * 68, reed],
      ],
      INK,
      3,
    );
  piece(
    pen,
    [
      [-70, reed - 5],
      [70, reed - 5],
      [70, reed],
      [-70, reed],
    ],
    stuff,
    0.2,
  );
  for (let x = -64; x <= 64; x += 8)
    line(
      pen,
      [
        [x, reed],
        [x, reed + 4],
      ],
      INK,
      1,
    );
  cuts(pen, stuff.cut, [[-60, reed - 2.6, 46, 0.5]]);
};
