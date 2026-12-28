import { blob, box, cuts, dot, line, pane, ring, shape, smoke } from '../../pen/marks.js';
import { TAU } from '../../pen/numbers.js';
import type { Pen } from '../../pen/pen.js';
import { CREAM, WARM, YELLOW } from '../../pen/tones.js';
import type { Look } from '../look.js';
import { spoked } from './tyre.js';

/** A coach behind: a curved roof and a row of windows with heads in some of them. */
function carriage(pen: Pen, turn: number, look: Look): void {
  const { ink, cut, paper } = look.tones;
  blob(
    pen,
    [
      [-123, -49],
      [-112, -56.4],
      [-66, -58],
      [-20, -56.4],
      [-9, -49],
      [-66, -50],
    ],
    ink,
  );
  box(pen, -122, -50, 112, 34, ink);
  for (let window = 0; window < 7; window += 1) {
    const x = -117.4 + window * 15.4;
    pane(pen, { x, y: -45, width: 10.6, height: 14 }, look.thread ? YELLOW : paper, { bars: ink });
    if (window % 3 === 1) {
      dot(pen, x + 5.4, -36.6, 2.6, ink);
      blob(
        pen,
        [
          [x + 1.6, -31],
          [x + 3, -34],
          [x + 8, -34],
          [x + 9.4, -31],
        ],
        ink,
      );
    }
  }
  line(
    pen,
    [
      [-120, -24],
      [-12, -24],
    ],
    cut,
    1.2,
  );
  line(
    pen,
    [
      [-120, -20.4],
      [-12, -20.4],
    ],
    cut,
    0.5,
  );
  for (const x of [-108, -92, -40, -24]) spoked(pen, { x, y: -7.6, radius: 7.6, turn }, 6, look.tones);
}

/** The tender, heaped with coal. */
function tender(pen: Pen, turn: number, { tones }: Look): void {
  const { ink, cut } = tones;
  blob(
    pen,
    [
      [-1, -40],
      [4, -47],
      [10, -44],
      [16, -50],
      [22, -45],
      [27, -40],
    ],
    ink,
  );
  cuts(pen, cut, [
    [3, -43, 5, 0.9, -0.6],
    [13, -46, 6, 0.9, 0.5],
    [20, -43, 5, 0.8, -0.3],
  ]);
  box(pen, -3, -41, 32, 25, ink);
  line(
    pen,
    [
      [-1, -38],
      [27, -38],
    ],
    cut,
    0.9,
  );
  line(
    pen,
    [
      [1, -34],
      [1, -20],
      [25, -20],
      [25, -34],
      [1, -34],
    ],
    cut,
    0.5,
  );
  line(
    pen,
    [
      [-10, -20],
      [-3, -20],
    ],
    ink,
    3,
  );
  line(
    pen,
    [
      [29, -20],
      [36, -20],
    ],
    ink,
    3,
  );
  for (const x of [5, 21]) spoked(pen, { x, y: -7.6, radius: 7.6, turn }, 6, tones);
}

/** Cab, boiler, domes and chimney, the cowcatcher and the lamp. */
function boiler(pen: Pen, look: Look): void {
  const { ink, cut, paper } = look.tones;
  box(pen, 34, -62, 24, 42, ink);
  box(pen, 30, -66, 32, 5, ink);
  pane(pen, { x: 39, y: -56, width: 13, height: 14 }, paper);
  // The driver at his window.
  dot(pen, 46, -49, 3, ink);
  blob(
    pen,
    [
      [41, -42],
      [43, -46.6],
      [49, -46.6],
      [51, -42],
    ],
    ink,
  );
  box(pen, 56, -50, 46, 26, ink);
  box(pen, 101, -52, 11, 30, ink);
  dot(pen, 112, -37, 8.6, ink);
  ring(pen, 112, -37, 5.6, 0.7, cut);
  box(pen, 34, -24, 80, 7, ink);
  shape(
    pen,
    [
      [99, -52],
      [97, -66],
      [95, -71],
      [113, -71],
      [111, -66],
      [109, -52],
    ],
    ink,
    0.3,
  );
  line(
    pen,
    [
      [96.6, -68.6],
      [111.4, -68.6],
    ],
    cut,
    1,
  );
  for (const [x, size] of [
    [68, 7],
    [85, 5],
  ] as const) {
    pen.beginPath();
    pen.arc(x, -50, size, Math.PI, TAU);
    pen.fill(ink);
    cuts(pen, cut, [[x - size * 0.7, -52, size * 0.9, 0.6, -0.7]]);
  }
  for (const x of [62, 76, 92])
    line(
      pen,
      [
        [x, -49],
        [x, -25],
      ],
      cut,
      0.8,
    );
  line(
    pen,
    [
      [57, -45.6],
      [99, -45.6],
    ],
    paper,
    1.1,
  );
  shape(
    pen,
    [
      [112, -19],
      [125, -1],
      [106, -1],
      [106, -19],
    ],
    ink,
    0.2,
  );
  for (const x of [110, 114.6, 119])
    line(
      pen,
      [
        [x - 2.6, -17],
        [x + 1.6, -3],
      ],
      cut,
      0.7,
    );
  box(pen, 112, -55, 7, 8, ink);
  dot(pen, 118.6, -51, 2.6, look.thread ? YELLOW : CREAM);
}

/** The great driving wheels and the rod that joins them. */
function driving(pen: Pen, turn: number, { tones }: Look): void {
  for (const x of [48, 75]) spoked(pen, { x, y: -12.6, radius: 12.6, turn }, 10, tones);
  for (const x of [93, 106]) spoked(pen, { x, y: -6.4, radius: 6.4, turn: turn * 2 }, 6, tones);
  const crank: readonly [number, number] = [Math.cos(turn) * 6, Math.sin(turn) * 6];
  const [dx, dy] = crank;
  line(
    pen,
    [
      [48 + dx, -12.6 + dy],
      [75 + dx, -12.6 + dy],
      [94, -17],
    ],
    tones.ink,
    4,
  );
  line(
    pen,
    [
      [48 + dx, -12.6 + dy],
      [75 + dx, -12.6 + dy],
      [94, -17],
    ],
    tones.cut,
    1.4,
  );
  for (const x of [48, 75]) dot(pen, x + dx, -12.6 + dy, 1.8, tones.ink);
}

/** A steam engine with its tender and a carriage. */
export function steamTrain(pen: Pen, turn: number, going: number, look: Look): void {
  const jolt = Math.sin(look.time * 16) * 0.5 * going;
  // Smoke pours back when it runs and climbs straight when it stands.
  smoke(
    pen,
    {
      x: 104,
      y: -73,
      puffs: going > 0.5 ? 9 : 4,
      size: 4 + going * 3,
      rise: 30 - going * 10,
      wind: -going * 110 + 6,
      seed: 3,
      speed: 0.11 + going * 0.3,
    },
    look.time,
    WARM[2],
    0.9,
  );
  pen.save();
  pen.translate(0, jolt);
  carriage(pen, turn * 1.6, look);
  tender(pen, turn * 1.6, look);
  boiler(pen, look);
  pen.restore();
  driving(pen, turn, look);
}
