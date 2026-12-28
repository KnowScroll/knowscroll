import { cuts, dot, line, ring, type Spot } from '../../pen/marks.js';
import type { Pen } from '../../pen/pen.js';
import { INK, PAPER } from '../../pen/tones.js';
import { sweeps } from '../carve.js';
import { cord, faded, piece, round, stuffOf, threadGlow, turned, type Stuff } from '../kit.js';
import type { DrawThing } from '../look.js';

const PIVOT = -86;
const ARM = 54;

/** A stepped foot and a turned column. */
function drawStand(pen: Pen, stuff: Stuff): void {
  const { cut } = stuff;
  piece(
    pen,
    [
      [-30, 0],
      [-28, -5],
      [28, -5],
      [30, 0],
    ],
    stuff,
  );
  piece(
    pen,
    [
      [-19, -5],
      [-16, -10],
      [16, -10],
      [19, -5],
    ],
    stuff,
  );
  round(
    pen,
    [
      [-7, -10],
      [-4, -16],
      [-3, -30],
      [-5.6, -36],
      [-2.6, -42],
      [-2.2, -80],
      [2.2, -80],
      [2.6, -42],
      [5.6, -36],
      [3, -30],
      [4, -16],
      [7, -10],
    ],
    stuff,
  );
  cuts(pen, cut, [
    [-25, -2.6, 18, 0.5],
    [-13, -7.6, 10, 0.45],
    [-1.2, -46, 30, 0.45, -1.57],
    [-3.6, -36, 7.2, 0.45],
  ]);
}

/** A pan on its three chains, hung from `x, y`, with as much weight in it as `load`. */
function drawPan(pen: Pen, [x, y]: Spot, load: number, stuff: Stuff): void {
  const { cut, body, thread } = stuff;
  const chain = thread ? INK : body;
  for (const across of [-19, 0, 19])
    line(
      pen,
      [
        [x, y],
        [x + across, y + 44],
      ],
      chain,
      across === 0 ? 0.8 : 1.1,
      [2.6, 1.2],
    );
  faded(pen, load, () => {
    const top = y + 44 - 14 * load;
    piece(
      pen,
      [
        [x - 9, y + 45],
        [x - 7, top + 2],
        [x + 7, top + 2],
        [x + 9, y + 45],
      ],
      { ...stuff, body: INK, thread: false },
      0.2,
    );
    ring(pen, x, top - 0.6, 3, 1.8, INK);
    cuts(pen, PAPER, [[x - 5.6, y + 42, Math.max(0, y + 42 - top - 6), 0.8, -1.5]]);
  });
  round(
    pen,
    [
      [x - 24, y + 43],
      [x - 17, y + 49],
      [x - 8, y + 52],
      [x + 8, y + 52],
      [x + 17, y + 49],
      [x + 24, y + 43],
      [x, y + 45],
    ],
    stuff,
  );
  cord(
    pen,
    [
      [x - 21, y + 45],
      [x - 9, y + 49.4],
      [x + 6, y + 49.6],
    ],
    cut,
    0.9,
  );
  line(
    pen,
    [
      [x - 24.6, y + 43],
      [x + 24.6, y + 43],
    ],
    chain,
    1.6,
  );
  dot(pen, x, y, 2.2, chain);
}

/** A beam balance. The pan that is down carries the weight that brought it down. */
export const scales: DrawThing = (pen, look) => {
  const stuff = stuffOf(look);
  const { cut } = stuff;
  const left = look.is('left-down');
  const right = look.is('right-down');
  threadGlow(pen, stuff, 0, -56, 80);
  // A level beam still breathes a little.
  const tilt = (right - left) * 0.2 + Math.sin(look.time * 1.3) * 0.006;
  drawStand(pen, stuff);
  for (const [side, load] of [
    [-1, left],
    [1, right],
  ] as const) {
    drawPan(pen, [side * Math.cos(tilt) * ARM, PIVOT + side * Math.sin(tilt) * ARM], load, stuff);
  }
  turned(pen, 0, PIVOT, tilt, () => {
    piece(
      pen,
      [
        [-ARM - 2, -1.6],
        [-20, -2.6],
        [-4, -4],
        [4, -4],
        [20, -2.6],
        [ARM + 2, -1.6],
        [ARM + 2, 1.6],
        [20, 2.6],
        [4, 4],
        [-4, 4],
        [-20, 2.6],
        [-ARM - 2, 1.6],
      ],
      stuff,
      0.15,
    );
    for (const side of [-1, 1]) dot(pen, side * ARM, 0, 3.4, stuff.thread ? INK : stuff.body);
    cuts(pen, cut, [
      [-48, -0.4, 34, 0.5, 0.01],
      [12, 0.2, 32, 0.5, -0.01],
    ]);
    // The tongue that stands upright when the beam is level.
    piece(
      pen,
      [
        [-1.3, -2],
        [0, -13.6],
        [1.3, -2],
      ],
      stuff,
      0,
    );
  });
  dot(pen, 0, PIVOT, 4.6, stuff.thread ? INK : stuff.body);
  dot(pen, 0, PIVOT, 1.6, stuff.thread ? stuff.body : PAPER);
  sweeps(pen, stuff.thread ? INK : cut, [[[-3.4, -97], [0, -100.4], [3.4, -97], 0.7]]);
};
