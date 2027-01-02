import { blob, box, cuts, dot, ring, shape, type Spot } from '../../pen/marks.js';
import type { Pen } from '../../pen/pen.js';
import { INK, WATER, YELLOW } from '../../pen/tones.js';
import type { Tones } from '../../pen/tones.js';

/** What the water comes out of. The water keeps its own colour; where the thing is the thread, its mouth is the yellow part. */
export interface Mouth {
  readonly tones: Tones;
  readonly thread: boolean;
  readonly time: number;
}

function pool(pen: Pen, y: number, wide: number, high: number): void {
  pen.beginPath();
  pen.ellipse(0, y, wide + 1.6, high + 1.6, 0, 0, Math.PI * 2);
  pen.fill(INK);
  pen.beginPath();
  pen.ellipse(0, y, wide, high, 0, 0, Math.PI * 2);
  pen.fill(WATER);
}

/**
 * The pale crust a hot spring leaves: low wide steps round a pool. It is flat and pale on purpose, for a dark pointed cone is read
 * as a volcano.
 */
export function drawTerrace(pen: Pen, { tones: { paper, mid }, thread, time }: Mouth): void {
  const stone = thread ? YELLOW : paper;
  const outline: readonly Spot[] = [
    [-49, 1],
    [-46, -4],
    [-36, -4.6],
    [-33, -8.4],
    [-23, -9],
    [-20, -12],
    [20, -12],
    [23, -9],
    [33, -8.4],
    [36, -4.6],
    [46, -4],
    [49, 1],
  ];
  shape(pen, outline, INK, 0.4);
  shape(
    pen,
    outline.map(([x, y]) => [x * 0.955, Math.min(0, y + 1.5)] as const),
    stone,
    0.4,
  );
  cuts(pen, mid, [
    [-44, -3, 17, 0.6, 0.02],
    [27, -3, 17, 0.6, -0.02],
    [-32, -7.2, 13, 0.6, 0.02],
    [19, -7.2, 13, 0.6, -0.02],
    [-10, -3, 21, 0.5, 0],
  ]);
  pool(pen, -11, 17, 2.8);
  cuts(pen, paper, [[-11 + Math.sin(time * 2.2) * 3, -11, 13, 0.7, 0.04]]);
}

/** A round bowl of stone, seen from a little above, with water in it and its rim at `y`. */
function bowl(pen: Pen, { tones: { cut }, thread, time }: Mouth, y: number, wide: number): void {
  blob(
    pen,
    [
      [-wide, y],
      [-wide * 0.82, y + wide * 0.22],
      [-wide * 0.42, y + wide * 0.31],
      [wide * 0.42, y + wide * 0.31],
      [wide * 0.82, y + wide * 0.22],
      [wide, y],
    ],
    INK,
  );
  pen.beginPath();
  pen.ellipse(0, y, wide + 1, wide * 0.13, 0, 0, Math.PI * 2);
  pen.fill(thread ? YELLOW : INK);
  pool(pen, y, wide - 6, wide * 0.075);
  cuts(pen, cut, [
    [-wide * 0.72, y + wide * 0.18, wide * 0.44, 0.8, 0.22],
    [wide * 0.26, y + wide * 0.24, wide * 0.5, 0.8, -0.2],
  ]);
  cuts(pen, INK, [[-wide * 0.5 + Math.sin(time * 2.4) * 3, y, wide * 0.4, 0.6, 0.03]]);
}

/** A fountain of two bowls, one over the other on a turned stem: it is known for a fountain when no water rises. */
export function drawBasin(pen: Pen, mouth: Mouth): void {
  const { cut } = mouth.tones;
  shape(
    pen,
    [
      [-15, 0],
      [-8, -5],
      [-10, -11],
      [10, -11],
      [8, -5],
      [15, 0],
    ],
    INK,
    0.3,
  );
  bowl(pen, mouth, -22, 47);
  shape(
    pen,
    [
      [-7, -22],
      [-4, -27],
      [-6, -34],
      [-3, -40],
      [-4, -44],
      [4, -44],
      [3, -40],
      [6, -34],
      [4, -27],
      [7, -22],
    ],
    INK,
    0.3,
  );
  cuts(pen, cut, [[-2.6, -36, 9, 0.7, -Math.PI / 2 + 0.2]]);
  bowl(pen, mouth, -47, 23);
  box(pen, -2.6, -55, 5.2, 9, INK, 0.2);
}

/** One length of the main, from its torn end outwards, with its flange and the lips of the tear bent up. */
function length(pen: Pen, { tones: { paper }, thread }: Mouth): void {
  shape(
    pen,
    [
      [50, -23],
      [17, -23],
      [13, -36],
      [11, -24],
      [3, -31],
      [7, -19],
      [1, -15],
      [9, -12],
      [5, -6],
      [50, -6],
    ],
    INK,
    0.2,
  );
  // The light along the round of it, which is what makes a bar a pipe.
  cuts(pen, paper, [
    [13, -19.6, 36, 1.3],
    [16, -16.6, 30, 0.6],
  ]);
  box(pen, 27, -27, 8, 25, INK, 0.3);
  box(pen, 28.6, -25.4, 4.8, 21.8, thread ? YELLOW : paper, 0.2);
  for (const y of [-21.6, -8]) dot(pen, 31, y, 1.3, INK);
  box(pen, 37, -6, 9, 6.6, INK, 0.3);
}

/** A water main on two blocks, torn open in the middle, with the wheel of its valve and the water it has let out. */
export function drawPipe(pen: Pen, mouth: Mouth): void {
  blob(
    pen,
    [
      [-44, 1],
      [-24, -2.6],
      [0, -1.4],
      [30, -2.6],
      [47, 1],
    ],
    WATER,
  );
  for (const side of [-1, 1]) {
    pen.save();
    pen.scale(side, 1);
    length(pen, mouth);
    pen.restore();
  }
  const wheel = mouth.thread ? YELLOW : mouth.tones.paper;
  box(pen, 40.6, -34, 3.4, 12, INK, 0.2);
  ring(pen, 42.3, -38, 7.4, 4.2, INK);
  ring(pen, 42.3, -38, 7.4, 1.8, wheel);
  cuts(pen, INK, [
    [35.6, -38, 13.4, 1.5],
    [42.3, -44.7, 13.4, 1.5, Math.PI / 2],
  ]);
}
