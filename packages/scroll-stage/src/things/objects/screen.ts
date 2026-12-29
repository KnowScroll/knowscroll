import { cuts, dot, line, shape, type Spot } from '../../pen/marks.js';
import { chance, ramp } from '../../pen/numbers.js';
import type { Pen } from '../../pen/pen.js';
import { INK, PAPER, WARM, YELLOW, YELLOW_RGB } from '../../pen/tones.js';
import { faded, lettered, piece, stuffOf } from '../kit.js';
import type { DrawThing, Look } from '../look.js';
import { brokenPage, chart, webPage } from './screen-pages.js';

const GLASS: readonly Spot[] = [
  [-88, -122],
  [88, -122],
  [88, -30],
  [-88, -30],
];

const COLUMNS = 17;
const ROWS = 9;
/** How much of the page is taken in each state of the squares. */
const TAKEN = { empty: 0, few: 0.05, half: 0.5, full: 1 } as const;
type Squares = keyof typeof TAKEN;
const SQUARES = Object.keys(TAKEN) as readonly Squares[];

/** A page of small squares: `share` of them are taken, from the bottom up, and the others are empty. */
function squares(pen: Pen, look: Look, share: number): void {
  const taken = share * COLUMNS * ROWS;
  for (let index = 0; index < COLUMNS * ROWS; index += 1) {
    const row = Math.floor(index / COLUMNS);
    const x = -83.6 + ((index * 7) % COLUMNS) * 10;
    const place = (up: number): readonly Spot[] => {
      const y = -40.4 - row * 10 - up;
      return [
        [x, y],
        [x + 7.4, y],
        [x + 7.4, y + 7.4],
        [x, y + 7.4],
      ];
    };
    if (index >= taken) {
      line(pen, [...place(0), ...place(0).slice(0, 1)], WARM[1], 0.8);
      continue;
    }
    // Each one drops the last little way into its place.
    const above = (1 - Math.min(1, taken - index)) * 8;
    shape(pen, place(above), INK, 0);
    if (chance(index) < 0.14) dot(pen, x + 3.7, -36.7 - row * 10 - above, 1.6, PAPER);
  }
  if (look.sign === '') return;
  const plate: readonly Spot[] = [
    [-72, -88],
    [72, -88],
    [72, -64],
    [-72, -64],
  ];
  shape(pen, plate, PAPER, 0.2);
  line(pen, [...plate, [-72, -88]], INK, 1.6);
  lettered(pen, look.sign, { x: 0, y: -71, width: 124, most: 17 }, INK);
}

/** A great screen on its stand: dark, showing a page, a chart, a page that will not load, or a page of squares. */
export const screen: DrawThing = (pen, look) => {
  const stuff = stuffOf(look);
  const { cut } = stuff;
  const on = look.is('on');
  const grid = SQUARES.reduce((sum, state) => sum + look.is(state), 0);
  const taken = SQUARES.reduce((sum, state) => sum + look.is(state) * TAKEN[state], 0) / Math.max(grid, 0.001);
  const rising = look.is('chart');
  const broken = look.is('broken');
  // Out of a dark screen the page lights at once, so that the first squares are already seen.
  const lit = Math.min(1, on + rising + broken + grid * 4);
  if (look.thread) pen.glow(0, -76, 130, YELLOW_RGB, 0.3);
  // Two feet and their posts.
  for (const side of [-1, 1]) {
    piece(
      pen,
      [
        [side * 48, -24],
        [side * 56, -24],
        [side * 58, -4],
        [side * 46, -4],
      ],
      stuff,
      0.1,
    );
    piece(
      pen,
      [
        [side * 34, -5],
        [side * 70, -5],
        [side * 72, 0],
        [side * 32, 0],
      ],
      stuff,
      0.2,
    );
  }
  piece(
    pen,
    [
      [-95, -130],
      [95, -130],
      [95, -22],
      [-95, -22],
    ],
    stuff,
    0.3,
  );
  shape(pen, GLASS, WARM[3], 0.1);
  line(
    pen,
    [
      [-80, -48],
      [-80, -112],
      [-52, -115],
    ],
    WARM[1],
    2,
  );
  line(
    pen,
    [
      [-72, -44],
      [-72, -70],
    ],
    WARM[1],
    1,
  );
  faded(pen, lit, () => {
    pen.glow(0, -76, 140, look.thread ? YELLOW_RGB : [235, 216, 172], 0.35);
    // The page stays pale even on the yellow screen, so that what is on it can be seen.
    shape(pen, GLASS, PAPER, 0.1);
  });
  // Between the squares and the page one goes before the other comes, so that they are never read through each other.
  const toSquares = on > 0 && grid > 0;
  faded(pen, toSquares ? ramp(0.5, 0.9, on) : on, () => webPage(pen, look.sign));
  faded(pen, rising, () => chart(pen, look));
  faded(pen, broken, () => brokenPage(pen));
  faded(pen, on > 0 ? ramp(0.5, 0.9, grid) : Math.min(1, grid * 4), () => squares(pen, look, taken));
  line(pen, [...GLASS, [-88, -122]], cut, 1.2);
  dot(pen, 0, -26, 1.8, lit > 0.5 ? (look.thread ? YELLOW : PAPER) : WARM[2]);
  cuts(pen, cut, [
    [-90, -126.6, 60, 0.7],
    [30, -126.8, 40, 0.5],
  ]);
};
