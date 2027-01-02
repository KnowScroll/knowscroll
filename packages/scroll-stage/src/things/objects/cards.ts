import { blob, line, shape, type Spot } from '../../pen/marks.js';
import { chance, clamp, ease, mix } from '../../pen/numbers.js';
import type { Pen } from '../../pen/pen.js';
import { INK, PAPER, WARM, YELLOW } from '../../pen/tones.js';
import { sweeps } from '../carve.js';
import { faded, stuffOf, threadGlow, turned, type Stuff } from '../kit.js';
import type { DrawThing } from '../look.js';

const WIDE = 24;
const HIGH = 34;

/** The four suits, about 8 high, at `x, y`. */
function suit(pen: Pen, kind: number, x: number, y: number): void {
  if (kind === 0) {
    pen.beginPath();
    pen.moveTo(x, y + 5.4);
    pen.bezierCurveTo(x - 8.4, y - 0.6, x - 3.6, y - 7.4, x, y - 2.6);
    pen.bezierCurveTo(x + 3.6, y - 7.4, x + 8.4, y - 0.6, x, y + 5.4);
    pen.fill(INK);
  } else if (kind === 1) {
    shape(
      pen,
      [
        [x, y - 5.4],
        [x + 4, y],
        [x, y + 5.4],
        [x - 4, y],
      ],
      INK,
      0,
    );
  } else if (kind === 2) {
    blob(
      pen,
      [
        [x, y - 5.4],
        [x + 5, y + 0.6],
        [x + 2.6, y + 3],
        [x, y + 1.4],
        [x - 2.6, y + 3],
        [x - 5, y + 0.6],
      ],
      INK,
    );
    shape(
      pen,
      [
        [x, y],
        [x + 2, y + 5.4],
        [x - 2, y + 5.4],
      ],
      INK,
      0,
    );
  } else {
    for (const [dx, dy] of [
      [0, -2.8],
      [-2.8, 1],
      [2.8, 1],
    ] as const) {
      pen.beginPath();
      pen.arc(x + dx, y + dy, 2.5, 0, Math.PI * 2);
      pen.fill(INK);
    }
    shape(
      pen,
      [
        [x, y],
        [x + 2, y + 5.4],
        [x - 2, y + 5.4],
      ],
      INK,
      0,
    );
  }
}

const SPADE = 2;

/** One card with its middle at 0,0, face up or back up. `large` gives it one great mark, as an ace has. */
function card(pen: Pen, face: number, up: boolean, stuff: Stuff, large = false): void {
  const corners: readonly Spot[] = [
    [-WIDE / 2, -HIGH / 2],
    [WIDE / 2, -HIGH / 2],
    [WIDE / 2, HIGH / 2],
    [-WIDE / 2, HIGH / 2],
  ];
  shape(pen, corners, stuff.thread ? YELLOW : PAPER, 0.15);
  line(pen, [...corners, corners[0]!], INK, 1.2);
  if (up) {
    pen.save();
    pen.translate(0, 1);
    pen.scale(large ? 1.7 : 1);
    suit(pen, face, 0, 0);
    pen.restore();
    pen.save();
    pen.translate(-WIDE / 2 + 5, -HIGH / 2 + 6);
    pen.scale(0.52);
    suit(pen, face, 0, 0);
    pen.restore();
    return;
  }
  shape(
    pen,
    [
      [-9, -14],
      [9, -14],
      [9, 14],
      [-9, 14],
    ],
    stuff.thread ? INK : WARM[3],
    0,
  );
  for (let step = -12; step <= 12; step += 6)
    sweeps(pen, stuff.thread ? YELLOW : PAPER, [[[-7, step - 3], [0, step + 1], [7, step - 3], 0.6]]);
  pen.beginPath();
  pen.arc(0, 0, 4, 0, Math.PI * 2);
  pen.fill(stuff.thread ? YELLOW : PAPER);
}

interface Place {
  readonly x: number;
  readonly y: number;
  readonly angle: number;
  readonly flat: number;
}

/** Stacked: a neat deck. Fanned: a hand spread about a point below. Dealt: thrown down in a row on the table. */
function places(index: number, count: number): { stacked: Place; fanned: Place; dealt: Place } {
  const share = count > 1 ? index / (count - 1) : 0.5;
  const angle = (share - 0.5) * Math.min(1.9, count * 0.26);
  return {
    stacked: { x: index * 1.4 - 3, y: -HIGH / 2 - 2 - index * 1.7, angle: 0, flat: 1 },
    fanned: { x: Math.sin(angle) * 30, y: -15 - Math.cos(angle) * 27, angle, flat: 1 },
    dealt: {
      x: mix(-28, 28, share) + (chance(index + 2) - 0.5) * 6,
      y: -9 - (index % 2) * 9,
      angle: (chance(index + 5) - 0.5) * 0.7,
      flat: 0.55,
    },
  };
}

/** Playing cards: a deck, a fan or a deal across the table. */
export const cards: DrawThing = (pen, look) => {
  const stuff = stuffOf(look);
  const count = clamp(look.count, 1, 10);
  const fanned = ease(0, 1, look.is('fanned'));
  const dealt = ease(0, 1, look.is('dealt'));
  threadGlow(pen, stuff, 0, -22, 52);
  for (let index = 0; index < Math.ceil(count); index += 1) {
    const { stacked, fanned: fan, dealt: down } = places(index, Math.ceil(count));
    const blend = (key: keyof Place): number =>
      stacked[key] + (fan[key] - stacked[key]) * fanned + (down[key] - stacked[key]) * dealt;
    const newest = index === Math.ceil(count) - 1;
    // The deck lies with the ace of spades on top: a pile of backs is taken for a box or a book.
    const ace = newest && fanned <= 0.5 && dealt <= 0.5;
    const up = ace || fanned > 0.5 || (dealt > 0.5 && index % 3 !== 2);
    faded(pen, newest ? count - Math.ceil(count) + 1 : 1, () =>
      turned(pen, blend('x'), blend('y'), blend('angle'), () => {
        pen.scale(1, blend('flat'));
        card(pen, ace ? SPADE : index % 4, up, stuff, ace);
      }),
    );
  }
};
