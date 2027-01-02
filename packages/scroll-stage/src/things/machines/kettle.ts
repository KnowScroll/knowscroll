import { cuts, dot, line, smoke, type Spot } from '../../pen/marks.js';
import type { Pen } from '../../pen/pen.js';
import { CREAM, INK, PAPER, WARM, YELLOW, YELLOW_RGB } from '../../pen/tones.js';
import { sweeps } from '../carve.js';
import { cord, faded, piece, round, stuffOf, threadGlow, turned, type Stuff } from '../kit.js';
import type { DrawThing, Look } from '../look.js';

/** The ring it stands on, with the small flames under it when it boils. */
function burner(pen: Pen, look: Look, stuff: Stuff, boiling: number): void {
  faded(pen, boiling, () => {
    pen.glow(-2, -8, 30, look.thread ? YELLOW_RGB : [235, 216, 172], 0.75);
    for (let tongue = 0; tongue < 7; tongue += 1) {
      const x = -20 + tongue * 6;
      const high = 5 + Math.sin(look.time * 10 + tongue * 2.1) * 1.4;
      cord(
        pen,
        [
          [x - 2, -5],
          [x, -5 - high],
          [x + 2, -5],
        ],
        look.thread ? YELLOW : CREAM,
        2.4,
      );
    }
  });
  line(
    pen,
    [
      [-28, -6],
      [26, -6],
    ],
    INK,
    2.6,
  );
  for (const x of [-24, 22])
    line(
      pen,
      [
        [x, -6],
        [x + (x < 0 ? -4 : 4), 0],
      ],
      INK,
      2.6,
    );
}

/** The kettle: a broad belly, the spout with its whistle, the lid with a knob and a hooped handle. */
function body(pen: Pen, stuff: Stuff, lift: number): void {
  const { cut } = stuff;
  cord(
    pen,
    [
      [-22, -38],
      [-24, -58],
      [-2, -63],
      [18, -56],
      [18, -38],
    ],
    INK,
    4.6,
  );
  cord(
    pen,
    [
      [-12, -61.4],
      [-2, -63],
      [8, -60.6],
    ],
    stuff.thread ? stuff.body : WARM[2],
    4.4,
  );
  // The spout.
  piece(
    pen,
    [
      [18, -30],
      [30, -44],
      [35, -46],
      [38, -41],
      [32, -37],
      [24, -18],
    ],
    stuff,
    0.2,
  );
  piece(
    pen,
    [
      [32, -49],
      [39, -45],
      [37, -40],
      [30, -44],
    ],
    stuff,
    0.1,
  );
  round(
    pen,
    [
      [-28, -10],
      [-31, -24],
      [-24, -37],
      [-12, -42],
      [8, -42],
      [20, -37],
      [27, -24],
      [24, -10],
      [12, -8],
      [-16, -8],
    ],
    stuff,
  );
  cord(
    pen,
    [
      [-29.4, -16],
      [-2, -13.6],
      [25.6, -16],
    ],
    cut,
    0.9,
  );
  sweeps(pen, stuff.thread ? PAPER : cut, [
    [[-24, -20], [-22, -31], [-13, -37.6], 2.4],
    [[-18, -13], [-2, -11], [14, -13], 0.7],
    [[21, -28], [23, -23], [22.6, -17], 0.8],
  ]);
  // The lid, which the steam lifts.
  turned(pen, -2, -42 - lift, -lift * 0.04, () => {
    round(
      pen,
      [
        [-15, 1],
        [-10, -5],
        [0, -7],
        [10, -5],
        [15, 1],
        [0, 2],
      ],
      stuff,
    );
    piece(
      pen,
      [
        [-2.4, -10],
        [2.4, -10],
        [2.4, -6],
        [-2.4, -6],
      ],
      stuff,
      0.1,
    );
    dot(pen, 0, -11.6, 3.4, INK);
    dot(pen, -1.1, -12.6, 0.9, PAPER);
    cuts(pen, stuff.cut, [[-9, -1.4, 18, 0.6]]);
  });
}

/** The jet of steam that stands out of the spout, and the cloud it makes. */
function steam(pen: Pen, time: number): void {
  const from: Spot = [36, -45];
  const puffs = Array.from({ length: 9 }, (_, puff) => {
    const age = (time * 1.3 + puff / 9) % 1;
    return {
      x: from[0] + age * 17,
      y: from[1] - age * age * 30 - age * 4 + Math.sin(puff * 3 + time * 5) * age * 2,
      size: 2 + age * 5.4,
    };
  });
  // All the shade first and all the light after, so that the puffs run into one cloud.
  for (const { x, y, size } of puffs) dot(pen, x, y, size + 0.7, WARM[1]);
  for (const { x, y, size } of puffs) dot(pen, x - 0.5, y - 0.7, size, PAPER);
  smoke(pen, { x: 0, y: -60, puffs: 3, size: 2, rise: 12, wind: -5, seed: 6, speed: 0.5 }, time, WARM[0], 0.8);
}

/** A kettle on its ring: cold and quiet, or boiling, its lid dancing and steam shooting from the spout. */
export const kettle: DrawThing = (pen, look) => {
  const stuff = stuffOf(look);
  const boiling = look.is('boiling');
  threadGlow(pen, stuff, 0, -28, 46);
  burner(pen, look, stuff, boiling);
  const rattle = Math.abs(Math.sin(look.time * 13 + 1)) * boiling;
  turned(pen, Math.sin(look.time * 31) * 0.5 * boiling, 0, 0, () => body(pen, stuff, rattle * 2.6));
  faded(pen, boiling, () => steam(pen, look.time));
};
