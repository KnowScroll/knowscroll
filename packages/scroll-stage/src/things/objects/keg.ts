import { blob, box, cuts, dot, line } from '../../pen/marks.js';
import { ramp } from '../../pen/numbers.js';
import type { Pen } from '../../pen/pen.js';
import { CREAM, INK, PAPER, WARM } from '../../pen/tones.js';
import { sweeps } from '../carve.js';
import { cord, faded, lettered, piece, round, stuffOf, threadGlow, turned, type Stuff } from '../kit.js';
import type { DrawThing } from '../look.js';

/** A steel beer keg: two rolled rims with hand holes, the ribbed barrel between them and the valve on top. */
function body(pen: Pen, stuff: Stuff, sign: string): void {
  const { cut } = stuff;
  piece(
    pen,
    [
      [-5, -73],
      [5, -73],
      [5, -68],
      [-5, -68],
    ],
    stuff,
    0.1,
  );
  piece(
    pen,
    [
      [-24, -70],
      [24, -70],
      [25, -58],
      [-25, -58],
    ],
    stuff,
    0.15,
  );
  blob(
    pen,
    [
      [-17, -66.6],
      [-9, -67.4],
      [-8, -62.6],
      [-16, -62],
    ],
    INK,
  );
  blob(
    pen,
    [
      [17, -66.6],
      [9, -67.4],
      [8, -62.6],
      [16, -62],
    ],
    INK,
  );
  round(
    pen,
    [
      [-24, -59],
      [0, -61],
      [24, -59],
      [27, -46],
      [27, -24],
      [24, -11],
      [0, -9],
      [-24, -11],
      [-27, -24],
      [-27, -46],
    ],
    stuff,
  );
  for (const y of [-49, -21]) {
    cord(
      pen,
      [
        [-27, y - 1],
        [-12, y + 1.6],
        [12, y + 1.6],
        [27, y - 1],
      ],
      INK,
      4,
    );
    cord(
      pen,
      [
        [-25, y - 3],
        [-12, y - 0.8],
        [12, y - 0.8],
        [25, y - 3],
      ],
      cut,
      0.9,
    );
  }
  piece(
    pen,
    [
      [-25, -12],
      [25, -12],
      [24, 0],
      [-24, 0],
    ],
    stuff,
    0.15,
  );
  line(
    pen,
    [
      [-23, -11],
      [23, -11],
    ],
    cut,
    0.8,
  );
  sweeps(pen, stuff.thread ? PAPER : cut, [
    [[-21, -55], [-23, -35], [-21, -15], 2.4],
    [[-16, -53], [-17.4, -44], [-17, -40], 0.8],
  ]);
  cuts(pen, cut, [[20, -42, 17, 0.6, 1.57]]);
  if (sign === '') return;
  box(pen, -17, -43, 34, 16, CREAM, 0.3);
  line(
    pen,
    [
      [-17, -43],
      [17, -43],
      [17, -27],
      [-17, -27],
      [-17, -43],
    ],
    INK,
    0.9,
  );
  lettered(pen, sign, { x: 0, y: -31.4, width: 30, most: 10 }, INK);
}

/** The end of the keg that faces us when it lies: its rim, the dished head and the valve in the middle. */
function head(pen: Pen, stuff: Stuff): void {
  for (const [wide, deep, colour] of [
    [25, 10, stuff.thread ? stuff.body : PAPER],
    [19, 7, stuff.thread ? stuff.mid : WARM[1]],
    [6, 2.6, INK],
  ] as const) {
    pen.beginPath();
    pen.ellipse(0, -66, wide, deep, 0, 0, Math.PI * 2);
    pen.fill(colour);
    pen.stroke(INK, 1.4);
  }
}

/** Full, it stands with froth at the tap; empty, it has been tipped on its side and the last drop has run out. */
export const keg: DrawThing = (pen, look) => {
  const stuff = stuffOf(look);
  const empty = ramp(0, 1, look.is('empty'));
  threadGlow(pen, stuff, 0, -34, 50);
  // Empty it rolls over onto its side and rocks a little, being light.
  const rock = Math.sin(look.time * 1.7) * 0.05 * ramp(0.8, 1, empty);
  turned(pen, -empty * 2, -empty * 24, empty * 1.5 + rock, () => {
    pen.translate(0, empty * 36);
    body(pen, stuff, look.sign);
    faded(pen, ramp(0.6, 1, empty), () => head(pen, stuff));
  });
  // The tap and what comes of it.
  faded(pen, 1 - empty, () => {
    // A pale plate so that the black tap shows against the steel.
    dot(pen, 8, -16, 8.4, stuff.thread ? INK : PAPER);
    dot(pen, 8, -16, 7, stuff.thread ? PAPER : WARM[0]);
    line(
      pen,
      [
        [6, -16],
        [16, -16],
        [16, -9],
      ],
      INK,
      3.6,
    );
    line(
      pen,
      [
        [11, -16],
        [11, -23],
      ],
      INK,
      2.2,
    );
    line(
      pen,
      [
        [7.6, -23.4],
        [14.4, -23.4],
      ],
      INK,
      2.6,
    );
    for (const [x, y, radius] of [
      [9, -2, 3.6],
      [14, -3.4, 4.4],
      [19, -2, 3.2],
    ] as const) {
      dot(pen, x, y, radius + 0.8, INK);
      dot(pen, x, y, radius, PAPER);
    }
    const drop = (look.time * 1.1) % 1;
    dot(pen, 16, -8 + drop * 4, 1.3, stuff.thread ? stuff.body : PAPER);
  });
  faded(pen, ramp(0.7, 1, empty), () => {
    blob(
      pen,
      [
        [24, -0.6],
        [28, -2.4],
        [34, -1],
        [29, 0.6],
      ],
      WARM[2],
    );
    dot(pen, 27, -7, 1.2, INK);
  });
};
