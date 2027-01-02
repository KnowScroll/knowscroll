import { gouge, type Spot } from '../pen/marks.js';
import { chance, mix, TAU } from '../pen/numbers.js';
import type { Pen } from '../pen/pen.js';
import { CREAM, EMBER_RGB, INK, YELLOW, YELLOW_RGB } from '../pen/tones.js';
import type { DrawThing } from './look.js';
import { segment } from './segment.js';

/** The head. It flies to the right, so its tails stream to the left. */
const HEAD = [58, -32] as const;

/** How far the dust tail reaches behind the head, and how far it has bowed up by its end. */
const REACH = 140;
const BOW = 12;

/** A point of the tail: `along` 0 at the head, 1 at its end; `side` -1 the upper edge, 1 the lower. */
function tailAt(along: number, side: number): Spot {
  const [x, y] = HEAD;
  return [x - REACH * along, y + side * (13 + along * 15) - BOW * along * along];
}

/** A line that follows the flow of the tail between two distances from the head. */
function flowLine(pen: Pen, side: number, from: number, to: number): void {
  for (let step = 0; step <= 8; step += 1) {
    const [x, y] = tailAt(mix(from, to, step / 8), side);
    if (step === 0) pen.moveTo(x, y);
    else pen.lineTo(x, y);
  }
}

/**
 * The broad tail of dust: one smooth fan that thins to nothing, so it is painted in five lengths, one over another, with the grain of the dust engraved along it.
 */
function dustTail(pen: Pen, time: number, colour: string): void {
  for (const reach of [1, 0.86, 0.72, 0.58, 0.44]) {
    pen.save();
    pen.fade(0.3);
    pen.beginPath();
    flowLine(pen, -1, 0, reach);
    for (let step = 8; step >= 0; step -= 1) pen.lineTo(...tailAt((reach * step) / 8, 1));
    pen.closePath();
    pen.fill(colour);
    pen.restore();
  }
  pen.beginPath();
  flowLine(pen, -1, 0, 0.66);
  flowLine(pen, 1, 0, 0.56);
  pen.stroke(INK, 1.5);
  pen.beginPath();
  flowLine(pen, -1, 0.7, 1);
  flowLine(pen, 1, 0.6, 0.96);
  for (const side of [-0.64, -0.24, 0.2, 0.62]) flowLine(pen, side, 0.14 + Math.abs(side) * 0.1, 1.02);
  // The dashes run back from the head.
  pen.stroke(INK, 0.8, [13, 5, 6, 4]);
  pen.beginPath();
  for (let speck = 0; speck < 16; speck += 1) {
    const flow = (((time * 0.22 + chance(speck)) % 1) + 1) % 1;
    const [x, y] = tailAt(0.2 + flow * 0.82, chance(speck + 40) * 1.6 - 0.8);
    gouge(pen, x, y, 9 * (1 - flow * 0.5), 0.8, Math.PI);
  }
  pen.fill(INK);
}

/** The thin straight tail of gas, blown directly away from the sun: two faint rays below the dust. */
function gasTail(pen: Pen, time: number, colour: string): void {
  const [x, y] = HEAD;
  for (const [dy, long] of [
    [25, 136],
    [17, 100],
  ] as const) {
    const end: Spot = [x - long, y + dy + Math.sin(time * 2 + dy) * 1.6];
    segment(pen, [x - 6, y + 5], end, INK, 2);
    segment(pen, [x - 6, y + 5], end, colour, 0.8);
  }
}

/** A bright round head in a crown of short rays, thrown forward the way it flies. */
function head(pen: Pen, colour: string): void {
  const [x, y] = HEAD;
  for (let ray = 0; ray < 9; ray += 1) {
    const angle = -1.6 + ray * 0.4;
    const reach = ray % 2 === 0 ? 27 : 21;
    const from: Spot = [x + Math.cos(angle) * 16, y + Math.sin(angle) * 16];
    const to: Spot = [x + Math.cos(angle) * reach, y + Math.sin(angle) * reach];
    segment(pen, from, to, INK, 2.8);
    segment(pen, from, to, colour, 1);
  }
  pen.beginPath();
  pen.arc(x, y, 13, 0, TAU);
  pen.stroke(INK, 2.4);
  pen.fill(colour);
  for (const [radius, from] of [
    [9.4, -1.9],
    [5.6, 1.2],
  ] as const) {
    pen.beginPath();
    pen.arc(x, y, radius, from, from + 3.4);
    pen.stroke(INK, 0.9, [7, 3, 3, 3]);
  }
}

/** A comet: a bright head, a great tail of dust and a thin one of gas. */
export const comet: DrawThing = (pen, look) => {
  const { time, thread } = look;
  const colour = thread ? YELLOW : CREAM;
  pen.save();
  pen.translate(0, Math.sin(time * 0.9 + look.seed) * 1.2);
  pen.glow(HEAD[0], HEAD[1], 46, thread ? YELLOW_RGB : EMBER_RGB, thread ? 0.85 : 0.45);
  gasTail(pen, time, colour);
  dustTail(pen, time, colour);
  head(pen, colour);
  pen.restore();
};
