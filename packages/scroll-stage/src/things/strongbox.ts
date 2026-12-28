import { cuts, dot, shape } from '../pen/marks.js';
import { mix } from '../pen/numbers.js';
import type { Pen } from '../pen/pen.js';
import { CREAM, GOLD, type Tones, YELLOW, YELLOW_LIGHT, YELLOW_RGB } from '../pen/tones.js';
import type { DrawThing } from './look.js';

export interface Chest {
  /** 0 the lid is down, 1 it stands open. */
  readonly open: number;
  /** It is the yellow thing of the story. */
  readonly thread: boolean;
  readonly tones: Tones;
}

/** The iron bands that cross box and lid, the same two on each, so that the lid belongs to its box. */
function bands(pen: Pen, top: number, bottom: number, tones: Tones): void {
  for (const x of [-7.4, 5.5]) {
    shape(
      pen,
      [
        [x, top],
        [x + 1.9, top],
        [x + 1.9, bottom],
        [x, bottom],
      ],
      tones.ink,
      0,
    );
    dot(pen, x + 0.95, (top + bottom) / 2, 0.35, tones.cut);
  }
}

function drawLid(pen: Pen, { open, thread, tones }: Chest): void {
  // Seen from the front, a lid that swings back shows more of itself, and past half way it shows its inside.
  const top = -9.4 - mix(6.1, 9.6, open);
  const spread = mix(11.5, 12.6, open);
  shape(
    pen,
    [
      [-13, -9.4],
      [13, -9.4],
      [mix(13, 13.6, open), mix(-10, -12, open)],
      [spread, top],
      [-spread, top],
      [mix(-13, -13.6, open), mix(-10, -12, open)],
    ],
    tones.ink,
    0.2,
    5,
  );
  const outside = open < 0.5;
  const face = outside ? (thread ? YELLOW : tones.mid) : tones.mid;
  shape(
    pen,
    [
      [-11.3, -10.3],
      [11.3, -10.3],
      [spread - 1.6, top + 1.5],
      [1.6 - spread, top + 1.5],
    ],
    face,
    0.2,
    6,
  );
  if (outside) {
    bands(pen, top + 0.4, -9.6, tones);
    cuts(pen, thread ? YELLOW_LIGHT : CREAM, [[-10.6, top + 2.2, 20, 0.45]]);
  } else {
    // The lining under the lid: quilted in two rows of short cuts.
    cuts(
      pen,
      thread ? GOLD : tones.cut,
      [-8, -3.5, 1, 5.5].flatMap((x) => [
        [x, top + 3.4, 3.4, 0.4, 0.5] as const,
        [x + 2, -12.4, 3.4, 0.4, -0.5] as const,
      ]),
    );
  }
}

/** Coins heaped to the rim: what an open box is for. */
function drawGold(pen: Pen, { open, thread, tones }: Chest): void {
  const coins = [
    [-9, -9.6],
    [-5.4, -10.4],
    [-1.6, -11],
    [2.4, -10.6],
    [6.2, -10.2],
    [9.6, -9.4],
    [-3.4, -12.6],
    [0.8, -13.2],
    [4.6, -12.2],
  ] as const;
  const colour = thread ? YELLOW : CREAM;
  for (const [x, y] of coins) {
    const lift = mix(-9, y, open);
    pen.beginPath();
    pen.ellipse(x, lift, 2.7, 1.45, x * 0.04, 0, Math.PI * 2);
    pen.fill(tones.ink);
    pen.beginPath();
    pen.ellipse(x, lift - 0.25, 2.25, 1.05, x * 0.04, 0, Math.PI * 2);
    pen.fill(colour);
  }
}

/** A banded strongbox with a domed lid and a lock, 26 wide and 17 high, its foot on 0. */
export function drawChest(pen: Pen, chest: Chest): void {
  const { open, thread, tones } = chest;
  if (open > 0) {
    drawLid(pen, chest);
    drawGold(pen, chest);
  }
  shape(
    pen,
    [
      [-13, 1],
      [13, 1],
      [13, -9.6],
      [-13, -9.6],
    ],
    tones.ink,
    0.2,
    3,
  );
  shape(
    pen,
    [
      [-11.4, -0.4],
      [11.4, -0.4],
      [11.4, -8.4],
      [-11.4, -8.4],
    ],
    thread ? YELLOW : tones.mid,
    0.2,
    4,
  );
  bands(pen, -9.4, 0.8, tones);
  cuts(pen, thread ? YELLOW_LIGHT : CREAM, [
    [-11, -7.4, 3.2, 0.3],
    [-4.6, -7.4, 3, 0.3],
    [8.2, -7.4, 2.8, 0.3],
    [-10.4, -2.4, 2.6, 0.25, 0.05],
  ]);
  if (open <= 0) drawLid(pen, chest);
  // The lock plate with its key hole.
  shape(
    pen,
    [
      [-2.3, -9.8],
      [2.3, -9.8],
      [2.3, -5.2],
      [0, -3.6],
      [-2.3, -5.2],
    ],
    tones.ink,
    0,
  );
  dot(pen, 0, -7.6, 0.95, thread ? YELLOW : CREAM);
  cuts(pen, thread ? YELLOW : CREAM, [[0, -7.4, 2.4, 0.4, Math.PI / 2]]);
}

export const strongbox: DrawThing = (pen, look) => {
  const open = look.is('open');
  if (look.thread) pen.glow(0, -20 - open * 6, 46 + open * 10, YELLOW_RGB, 0.45 + Math.sin(look.time * 2.1) * 0.04);
  pen.save();
  pen.translate(0, -2);
  pen.scale(2.06);
  drawChest(pen, { open, thread: look.thread, tones: look.tones });
  pen.restore();
};
