import { blob, cuts, dot, line, ring, shape } from '../../pen/marks.js';
import { chance, clamp, ramp } from '../../pen/numbers.js';
import type { Pen } from '../../pen/pen.js';
import { INK, PAPER, WARM, YELLOW, YELLOW_LIGHT } from '../../pen/tones.js';
import { faded, piece, round, stuffOf, threadGlow, turned, type Stuff } from '../kit.js';
import type { DrawThing, Look } from '../look.js';

/** The marks on a reel: a seven, a bar, a bell and a cherry. */
function symbol(pen: Pen, kind: number, x: number, y: number): void {
  if (kind === 0)
    line(
      pen,
      [
        [x - 3.4, y - 4],
        [x + 3.4, y - 4],
        [x - 1, y + 4.4],
      ],
      INK,
      2,
    );
  else if (kind === 1) {
    for (const row of [-3, 1.6])
      shape(
        pen,
        [
          [x - 4.4, y + row],
          [x + 4.4, y + row],
          [x + 4.4, y + row + 2.6],
          [x - 4.4, y + row + 2.6],
        ],
        INK,
        0,
      );
  } else if (kind === 2) {
    blob(
      pen,
      [
        [x - 4.4, y + 3],
        [x - 3, y - 2],
        [x, y - 4.6],
        [x + 3, y - 2],
        [x + 4.4, y + 3],
      ],
      INK,
    );
    dot(pen, x, y + 4.4, 1.4, INK);
  } else {
    line(
      pen,
      [
        [x - 2.4, y + 2],
        [x + 1, y - 4.6],
        [x + 2.8, y + 2],
      ],
      INK,
      0.8,
    );
    dot(pen, x - 2.4, y + 2.4, 2.4, INK);
    dot(pen, x + 2.8, y + 2.4, 2.4, INK);
  }
}

/** Three reels behind their windows; spinning, they blur past one after another. */
function reels(pen: Pen, look: Look): void {
  const spinning = look.is('spinning');
  const paying = look.is('paying');
  for (let reel = 0; reel < 3; reel += 1) {
    const x = -16 + reel * 16;
    shape(
      pen,
      [
        [x - 7, -74],
        [x + 7, -74],
        [x + 7, -52],
        [x - 7, -52],
      ],
      PAPER,
      0.1,
    );
    pen.save();
    pen.beginPath();
    pen.rect(x - 7, -74, 14, 22);
    pen.clip();
    if (spinning > 0.5) {
      const roll = (look.time * 52 + reel * 7) % 14;
      for (let row = -1; row < 3; row += 1) {
        const y = -75 + row * 14 + roll;
        faded(pen, 0.55, () => symbol(pen, (row + reel + 4) % 4, x, y));
        for (const dx of [-3, 0, 3])
          line(
            pen,
            [
              [x + dx, y - 9],
              [x + dx, y - 5],
            ],
            WARM[1],
            0.8,
          );
      }
    } else {
      // Paying, all three show the seven.
      symbol(pen, paying > 0.5 ? 0 : [2, 3, 1][reel]!, x, -63);
      faded(pen, 0.4, () => {
        symbol(pen, paying > 0.5 ? 1 : [0, 1, 3][reel]!, x, -76);
        symbol(pen, paying > 0.5 ? 2 : [3, 2, 0][reel]!, x, -50);
      });
    }
    pen.restore();
    line(
      pen,
      [
        [x - 7, -74],
        [x + 7, -74],
        [x + 7, -52],
        [x - 7, -52],
        [x - 7, -74],
      ],
      INK,
      1.2,
    );
  }
  if (paying > 0.5)
    line(
      pen,
      [
        [-27, -63],
        [-23.6, -63],
      ],
      PAPER,
      2,
    );
}

/** Coins tumbling out of the mouth into the tray and over it, as many streams as the count says. */
function payout(pen: Pen, look: Look, stuff: Stuff): void {
  const count = clamp(look.count, 1, 5);
  for (let index = 0; index < Math.ceil(count) * 5; index += 1) {
    const age = (look.time * 0.9 + chance(index)) % 1;
    const x = -4 + (chance(index + 7) - 0.5) * (14 + age * 40);
    const y = -24 + age * age * 22 - Math.sin(age * Math.PI) * 6;
    turned(pen, x, y, age * 5 + index, () => {
      pen.beginPath();
      pen.ellipse(0, 0, 3.2, 2, 0, 0, Math.PI * 2);
      pen.fill(stuff.thread ? YELLOW : WARM[0]);
      pen.stroke(INK, 0.7);
    });
  }
  // A heap of them in the tray, higher the more it pays.
  for (let index = 0; index < count * 7; index += 1) {
    pen.beginPath();
    pen.ellipse(-15 + chance(index + 2) * 30, -13 - chance(index + 4) * count * 1.5, 3, 1.4, 0, 0, Math.PI * 2);
    pen.fill(stuff.thread ? YELLOW : WARM[0]);
    pen.stroke(INK, 0.6);
  }
}

/** A fruit machine with its lever: still, spinning or paying out. */
export const slot: DrawThing = (pen, look) => {
  const stuff = stuffOf(look);
  const { cut } = stuff;
  const spinning = look.is('spinning');
  const paying = ramp(0, 1, look.is('paying'));
  threadGlow(pen, stuff, 0, -54, 66);
  piece(
    pen,
    [
      [-28, -8],
      [28, -8],
      [30, 0],
      [-30, 0],
    ],
    stuff,
    0.2,
  );
  round(
    pen,
    [
      [-27, -8],
      [-27, -70],
      [-24, -90],
      [-14, -100],
      [0, -103],
      [14, -100],
      [24, -90],
      [27, -70],
      [27, -8],
      [0, -7],
    ],
    stuff,
  );
  // The lamps round the crown of it.
  for (let lamp = 0; lamp < 7; lamp += 1) {
    const angle = Math.PI * (1.14 + lamp * 0.12);
    const [x, y] = [Math.cos(angle) * 20, -78 + Math.sin(angle) * 19];
    const lit =
      paying > 0.5
        ? (Math.floor(look.time * 6) + lamp) % 2 === 0
        : spinning > 0.5 && Math.floor(look.time * 9) % 7 === lamp;
    dot(pen, x, y, 2.6, INK);
    dot(pen, x, y, 1.7, lit ? (look.thread ? YELLOW_LIGHT : PAPER) : WARM[2]);
    if (lit) pen.glow(x, y, 8, [235, 216, 172], 0.8);
  }
  dot(pen, 0, -84, 6.4, PAPER);
  ring(pen, 0, -84, 5.2, 0.6, INK);
  symbol(pen, 0, 0, -84);
  shape(
    pen,
    [
      [-26, -78],
      [26, -78],
      [26, -48],
      [-26, -48],
    ],
    stuff.thread ? stuff.mid : INK,
    0.1,
  );
  line(
    pen,
    [
      [-26, -78],
      [26, -78],
      [26, -48],
      [-26, -48],
      [-26, -78],
    ],
    cut,
    1,
  );
  reels(pen, look);
  // The coin slot, the mouth and the tray.
  line(
    pen,
    [
      [14, -40],
      [20, -40],
    ],
    cut,
    1.6,
  );
  dot(pen, -16, -40, 3, cut);
  dot(pen, -16, -40, 1.6, INK);
  shape(
    pen,
    [
      [-11, -30],
      [11, -30],
      [9, -23],
      [-9, -23],
    ],
    INK,
    0.1,
  );
  line(
    pen,
    [
      [-11, -30],
      [11, -30],
    ],
    PAPER,
    0.8,
  );
  piece(
    pen,
    [
      [-22, -16],
      [22, -16],
      [19, -9],
      [-19, -9],
    ],
    stuff,
    0.15,
  );
  line(
    pen,
    [
      [-21, -15.4],
      [21, -15.4],
    ],
    PAPER,
    0.8,
  );
  // The lever, pulled down while the reels go.
  const pulled = spinning * (0.4 + 0.6 * Math.max(0, 1 - ((look.time * 0.5) % 1) * 2));
  line(
    pen,
    [
      [27, -44],
      [31, -44],
    ],
    INK,
    5,
  );
  line(
    pen,
    [
      [31, -44],
      [33, -76 + pulled * 46],
    ],
    INK,
    2.8,
  );
  dot(pen, 33, -78 + pulled * 46, 4.4, INK);
  dot(pen, 31.8, -79.4 + pulled * 46, 1.2, PAPER);
  faded(pen, paying, () => payout(pen, look, stuff));
  cuts(pen, cut, [
    [-23.6, -20, 44, 0.6, -1.55],
    [23, -24, 30, 0.45, -1.58],
  ]);
};
