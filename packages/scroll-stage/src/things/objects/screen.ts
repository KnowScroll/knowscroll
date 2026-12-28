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

/** Small squares coming in, row upon row from the bottom: none when `share` is 0, the screen full of them at 1. */
function filling(pen: Pen, look: Look, share: number): void {
  const columns = 17;
  const rows = 9;
  const done = share * columns * rows;
  for (let index = 0; index < Math.ceil(done); index += 1) {
    const row = Math.floor(index / columns);
    const column = (index * 7) % columns;
    // Each one drops the last little way into its place.
    const settle = Math.min(1, done - index);
    const x = -83.6 + column * 10;
    const y = -40.4 - row * 10 - (1 - settle) * 8;
    shape(
      pen,
      [
        [x, y],
        [x + 7.4, y],
        [x + 7.4, y + 7.4],
        [x, y + 7.4],
      ],
      INK,
      0,
    );
    if (chance(index) < 0.14) dot(pen, x + 3.7, y + 3.7, 1.6, PAPER);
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

/** A great screen on its stand: dark, showing a page, a chart or a page that will not load, or filling with squares. */
export const screen: DrawThing = (pen, look) => {
  const stuff = stuffOf(look);
  const { cut } = stuff;
  const on = look.is('on');
  const fill = look.is('filling');
  const rising = look.is('chart');
  const broken = look.is('broken');
  // Filling from a dark screen, the page lights at once, so that the first squares are already seen.
  const lit = Math.min(1, on + rising + broken + fill * 4);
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
  const toSquares = on > 0 && fill > 0;
  faded(pen, toSquares ? ramp(0.5, 0.9, on) : on, () => webPage(pen, look.sign));
  faded(pen, rising, () => chart(pen, look));
  faded(pen, broken, () => brokenPage(pen));
  // Between the page and the squares the change looks the same in both directions, so there the screen stays full:
  // a page that has filled does not drain when the story turns to `on` and back.
  faded(pen, on > 0 ? ramp(0.5, 0.9, fill) : Math.min(1, fill * 4), () => filling(pen, look, on > 0 ? 1 : fill));
  line(pen, [...GLASS, [-88, -122]], cut, 1.2);
  dot(pen, 0, -26, 1.8, lit > 0.5 ? (look.thread ? YELLOW : PAPER) : WARM[2]);
  cuts(pen, cut, [
    [-90, -126.6, 60, 0.7],
    [30, -126.8, 40, 0.5],
  ]);
};
