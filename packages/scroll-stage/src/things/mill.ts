import { fitLetters } from '@knowscroll/scroll-model/stage';
import { box, bricks, cuts, dot, line, pane, shape, sign, smoke, type Gouge, type Spot } from '../pen/marks.js';
import { chance, clamp, mix, series, TAU } from '../pen/numbers.js';
import type { Pen } from '../pen/pen.js';
import { CREAM, INK, type Tones, WARM } from '../pen/tones.js';
import type { DrawThing, Look } from './look.js';

/** Where the windows of the three working floors are: ten in a row. */
const WINDOWS = Array.from({ length: 30 }, (_, index) => ({
  x: -105 + (index % 10) * 18.6,
  y: -117 + Math.floor(index / 10) * 28,
}));

const ARCH: readonly Spot[] = [
  [14, 2],
  [14, -20],
  [20, -28],
  [32, -31],
  [44, -28],
  [50, -20],
  [50, 2],
];

function chimney(pen: Pen, tones: Tones): void {
  shape(
    pen,
    [
      [82, 2],
      [87, -226],
      [105, -226],
      [111, 2],
    ],
    tones.ink,
    0.4,
    9,
  );
  box(pen, 84, -228, 24, 8, tones.ink, 0.2);
  box(pen, 85, -214, 22, 3, tones.ink, 0.2);
  bricks(pen, { x: 89, y: -205, width: 15, height: 190 }, tones.mid, 60, 8);
  cuts(pen, tones.cut, [[91, -204, 150, 0.6, 1.585]]);
}

/** The block itself: walls, roof, the little gable with its clock, and the ground floor. */
function house(pen: Pen, tones: Tones): void {
  const { ink, cut, mid, paper } = tones;
  box(pen, -114, -128, 196, 130, ink, 0.4);
  shape(
    pen,
    [
      [-119, -126],
      [-100, -148],
      [68, -148],
      [87, -126],
    ],
    ink,
    0.4,
    3,
  );
  box(pen, -34, -164, 34, 18, ink, 0.3);
  shape(
    pen,
    [
      [-37, -163],
      [-17, -176],
      [3, -163],
    ],
    ink,
    0.2,
  );
  dot(pen, -17, -154, 5, paper);
  line(
    pen,
    [
      [-17, -157.4],
      [-17, -154],
      [-14.6, -153],
    ],
    ink,
    1,
  );
  const next = series(5);
  const slates: Gouge[] = Array.from({ length: 52 }, () => [
    -102 + next() * 165,
    -145 + next() * 17,
    5 + next() * 9,
    0.55,
  ]);
  cuts(pen, cut, [...slates, [-118, -126, 204, 1], [-114, -34, 196, 0.8]]);
  bricks(pen, { x: -111, y: -122, width: 190, height: 86 }, WARM[3], 170, 4);
  // The five low arches of the ground floor, with the counting house behind them.
  for (let arch = 0; arch < 5; arch += 1)
    pane(pen, { x: -105 + arch * 21, y: -26, width: 11, height: 18 }, mid, { arched: true, bars: ink });
}

/** One window of a working floor. A turning mill shows its looms at their work; a stopped one is dark. */
function workWindow(pen: Pen, tones: Tones, x: number, y: number, on: number): void {
  box(pen, x, y, 11, 18, tones.mid, 0.2);
  if (on > 0) {
    pen.save();
    pen.fade(on);
    box(pen, x, y, 11, 18, CREAM, 0.2);
    pen.restore();
  }
  box(pen, x + 5, y, 1, 18, tones.ink, 0);
  box(pen, x, y + 8, 11, 1, tones.ink, 0);
}

function workWindows(pen: Pen, look: Look): void {
  const working = look.is('working');
  const draw = (sheet: Pen): void =>
    WINDOWS.forEach(({ x, y }, index) =>
      workWindow(sheet, look.tones, x, y, clamp((working * 1.6 - chance(index + 4) * 0.6) * 3)),
    );
  if (working > 0 && working < 1) draw(pen);
  else
    pen.sprite(
      `mill windows ${working} ${look.tones.ink}`,
      { left: -108, top: -120, width: 184, height: 84 },
      look.detail,
      draw,
    );
  if (working <= 0.5) return;
  WINDOWS.forEach(({ x, y }, index) => {
    const beat = Math.sin(look.time * 9 + index * 2.1);
    box(pen, x + 1.5, y + 11 + beat * 1.4, 8, 1.7, look.tones.ink, 0);
    dot(pen, x + 5.5 + beat * 3.4, y + 15.4, 1.1, look.tones.ink);
  });
}

/** The engine behind its wide arch: a flywheel with a crank that drives a rod. */
function engine(pen: Pen, look: Look): void {
  const working = look.is('working');
  const { ink, mid } = look.tones;
  pen.save();
  pen.beginPath();
  ARCH.forEach((spot, index) => (index === 0 ? pen.moveTo(...spot) : pen.lineTo(...spot)));
  pen.closePath();
  pen.fill(mid);
  pen.clip();
  pen.save();
  pen.fade(working);
  box(pen, 12, -34, 40, 38, CREAM, 0);
  pen.restore();
  const angle = mix(0.7, (look.time * 1.6) % TAU, working);
  const hub: Spot = [37, -13];
  pen.beginPath();
  pen.arc(...hub, 12.5, 0, TAU);
  pen.stroke(ink, 2.6);
  for (let spoke = 0; spoke < 6; spoke += 1) {
    const turn = angle + (spoke / 6) * TAU;
    line(pen, [hub, [hub[0] + Math.cos(turn) * 12, hub[1] + Math.sin(turn) * 12]], ink, 1.2);
  }
  dot(pen, ...hub, 2.6, ink);
  line(
    pen,
    [
      [hub[0] + Math.cos(angle) * 6, hub[1] + Math.sin(angle) * 6],
      [21, -7 + Math.sin(angle) * 4],
    ],
    ink,
    2,
  );
  box(pen, 15, -14, 9, 17, ink, 0);
  pen.restore();
}

/** The board across the front, with the name or the year of the mill on it. */
function board(pen: Pen, words: string, tones: Tones): void {
  if (words === '') return;
  box(pen, -94, -51, 70, 14, tones.paper, 0.3);
  sign(pen, words, -59, -39.6, fitLetters(words, 60, 12.6), tones.ink === INK ? INK : tones.cut);
}

export const mill: DrawThing = (pen, look) => {
  const { tones } = look;
  const working = look.is('working');
  if (working > 0)
    smoke(
      pen,
      { x: 96, y: -230, puffs: 11, size: 9, rise: 80, wind: 62, seed: 1, speed: 0.07 },
      look.time,
      WARM[2],
      working,
    );
  pen.sprite(`mill ${tones.ink}`, { left: -124, top: -232, width: 240, height: 236 }, look.detail, (sheet) => {
    chimney(sheet, tones);
    house(sheet, tones);
  });
  workWindows(pen, look);
  engine(pen, look);
  board(pen, look.sign, tones);
};
