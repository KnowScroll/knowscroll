import { gouge, shape, type Spot } from '../../pen/marks.js';
import { chance, mix, TAU } from '../../pen/numbers.js';
import type { Pen } from '../../pen/pen.js';
import { CREAM, EMBER_RGB, INK, PAPER, YELLOW, YELLOW_RGB } from '../../pen/tones.js';
import type { DrawThing, Look } from '../look.js';
import { dwarfStar, giantStar, yellowStar, type Burning } from './kinds.js';

const HEART = -60;

const KINDS: Readonly<Record<string, readonly [(pen: Pen, burning: Burning) => void, radius: number]>> = {
  yellow: [yellowStar, 22],
  giant: [giantStar, 45],
  dwarf: [dwarfStar, 10],
};

/** Gas that rushes in on spiral paths, and rings that close on the heart. */
function infall(pen: Pen, amount: number, radius: number, { time, thread }: Look): void {
  const colour = thread ? YELLOW : CREAM;
  if (amount < 0.02) return;
  pen.save();
  pen.fade(amount);
  pen.beginPath();
  for (let streak = 0; streak < 26; streak += 1) {
    const age = (((time * 0.55 + chance(streak)) % 1) + 1) % 1;
    const out = mix(58, radius + 3, age * age);
    const angle = (streak / 26) * TAU + age * 1.5;
    const x = Math.cos(angle) * out;
    const y = Math.sin(angle) * out;
    gouge(pen, x, y, 9 + age * 13, 1.7, angle + Math.PI + 0.75);
  }
  // Pale with a black edge: black alone is lost against the night.
  pen.stroke(INK, 2.2);
  pen.fill(colour);
  for (let wave = 0; wave < 3; wave += 1) {
    const age = (((time * 0.4 + wave / 3) % 1) + 1) % 1;
    pen.beginPath();
    pen.arc(0, 0, mix(55, radius + 4, age), 0, TAU);
    pen.stroke(INK, 2.2 + age * 1.4, [9, 6]);
    pen.stroke(colour, 0.5 + age, [9, 6]);
  }
  pen.restore();
}

/** A ragged burst: tongues of very unequal length, none quite where the last one would put it. */
function burst(
  pen: Pen,
  points: number,
  reach: number,
  inner: number,
  seed: number,
  colour: string,
  time: number,
): void {
  const spots: Spot[] = Array.from({ length: points * 2 }, (_, index) => {
    const angle = ((index + (chance(index * 3 + seed) - 0.5) * 0.9) / (points * 2)) * TAU + seed;
    const throb = Math.sin(time * 4 + index) * 0.03;
    const long =
      index % 2 === 0 ? reach * (0.45 + chance(index + seed * 9) * 0.55 + throb) : inner * (0.7 + chance(index) * 0.6);
    return [Math.cos(angle) * long, Math.sin(angle) * long];
  });
  shape(pen, spots, colour, 0.9, seed * 5 + 1);
}

/** The star torn apart: burst within burst, the torn arcs of a shock going out, and pieces flung ahead of it. */
function blast(pen: Pen, amount: number, size: number, { time, thread }: Look): void {
  if (amount < 0.02) return;
  const colour = thread ? YELLOW : CREAM;
  pen.glow(0, 0, 90 * amount * size, thread ? YELLOW_RGB : EMBER_RGB, 0.75 * amount);
  pen.save();
  pen.scale(size);
  for (const [from, span, out, width] of [
    [-2.9, 1.1, 57, 3.6],
    [-1.3, 0.8, 52, 2.4],
    [0.2, 1.3, 58, 3.2],
    [2.1, 0.7, 50, 2],
  ] as const) {
    pen.beginPath();
    pen.arc(0, 0, out * amount, from, from + span);
    pen.stroke(INK, width + 1.8);
    pen.stroke(colour, width * 0.5);
  }
  burst(pen, 15, 58 * amount, 22 * amount, 1, INK, time);
  burst(pen, 12, 45 * amount, 19 * amount, 2, colour, time);
  burst(pen, 9, 29 * amount, 13 * amount, 3, INK, time);
  burst(pen, 8, 21 * amount, 9 * amount, 4, PAPER, time);
  pen.beginPath();
  for (let ray = 0; ray < 22; ray += 1) {
    const angle = (ray / 22) * TAU + chance(ray) * 0.3;
    const out = (30 + chance(ray + 8) * 26) * amount;
    gouge(pen, Math.cos(angle) * out, Math.sin(angle) * out, (6 + chance(ray + 3) * 14) * amount, 1.4, angle);
  }
  pen.fill(INK);
  // Lumps of the star, tumbling outwards.
  for (let piece = 0; piece < 11; piece += 1) {
    const angle = chance(piece + 11) * TAU;
    const out = (44 + chance(piece + 21) * 17 + Math.sin(time * 2 + piece)) * amount;
    const [x, y] = [Math.cos(angle) * out, Math.sin(angle) * out];
    const big = (1.6 + chance(piece) * 3.4) * amount;
    shape(
      pen,
      [
        [x - big, y],
        [x, y - big * 0.8],
        [x + big * 0.9, y + big * 0.2],
        [x - big * 0.2, y + big],
      ],
      INK,
      0.5,
      piece + 1,
    );
  }
  pen.restore();
}

/** A star: shining, falling in upon itself, or blown apart. */
export const star: DrawThing = (pen, look) => {
  const [draw, radius] = KINDS[look.look] ?? [yellowStar, 22];
  const collapsing = look.is('collapsing');
  const exploding = look.is('exploding');
  const { time, thread } = look;
  const squeeze = 1 - collapsing * 0.56;
  pen.save();
  pen.translate(0, HEART);
  pen.glow(
    0,
    0,
    (radius * 1.6 + 36) * squeeze,
    thread ? YELLOW_RGB : EMBER_RGB,
    (thread ? 0.75 : 0.42) * (1 - exploding),
  );
  infall(pen, collapsing, radius * squeeze, look);
  if (exploding < 0.98) {
    pen.save();
    pen.fade(1 - exploding);
    // It shudders as it falls in.
    pen.translate(Math.sin(time * 31) * collapsing * 0.9, Math.cos(time * 27) * collapsing * 0.9);
    pen.scale(squeeze * (1 + exploding * 0.3));
    draw(pen, { colour: thread ? YELLOW : CREAM, time, reach: 1 - collapsing * 0.86 });
    pen.restore();
  }
  // A giant bursts wider than a dwarf.
  blast(pen, exploding, 0.62 + radius * 0.0095, look);
  pen.restore();
};
