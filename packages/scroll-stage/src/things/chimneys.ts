import { box, cuts, shape, smoke, type Gouge } from '../pen/marks.js';
import { chance, clamp } from '../pen/numbers.js';
import type { Pen } from '../pen/pen.js';
import { type Tones, WARM } from '../pen/tones.js';
import type { DrawThing, Look } from './look.js';

interface Stack {
  readonly x: number;
  readonly height: number;
  readonly width: number;
  /** When it is put up: the stack with 0 is the first one, so one chimney stands in the middle. */
  readonly rank: number;
}

interface Depth {
  readonly name: 'far' | 'middle' | 'near';
  readonly stacks: readonly Stack[];
  /** Farther stacks are thinner air: they let the sky through. */
  readonly strength: number;
  readonly smoke: string;
  readonly puffs: number;
}

const NEAR_PLACES = [0, -72, 76, -142, 146, -36, 40, -178, 180, -108, 110, -16, 196, -196, 58, -56];

/** A hundred and twenty places in three rows, each with a fixed rank, so that a growing town keeps what it had. */
function plan(): readonly Depth[] {
  const near = NEAR_PLACES.map((x, index) => ({
    x,
    height: 100 + chance(index + 2) * 60,
    width: 9 + chance(index + 40) * 4,
    wish: index < 5 ? index : 5 + (index - 5) * 7,
  }));
  const middle = Array.from({ length: 32 }, (_, index) => ({
    x: -194 + ((index * 13) % 32) * 12.4 + chance(index + 60) * 6,
    height: 88 + chance(index + 70) * 58,
    width: 5.4 + chance(index + 80) * 2,
    wish: 7.5 + index * 3,
  }));
  const far = Array.from({ length: 72 }, (_, index) => ({
    x: -197 + ((index * 29) % 72) * 5.5 + chance(index + 90) * 3,
    height: 74 + chance(index + 100) * 58,
    width: 2.8 + chance(index + 110),
    wish: 10.5 + index * 1.5,
  }));
  const order = [...near, ...middle, ...far].map((stack) => stack.wish).sort((a, b) => a - b);
  const ranked = (stacks: typeof near): readonly Stack[] =>
    stacks.map(({ wish, ...stack }) => ({ ...stack, rank: order.indexOf(wish) }));
  return [
    { name: 'far', stacks: ranked(far), strength: 0.42, smoke: WARM[1], puffs: 2 },
    { name: 'middle', stacks: ranked(middle), strength: 0.68, smoke: WARM[2], puffs: 3 },
    { name: 'near', stacks: ranked(near), strength: 1, smoke: WARM[2], puffs: 8 },
  ];
}

const DEPTHS = plan();

/** How far a stack has been built, 0 to 1, when there are `count` of them. */
const builtOf = (stack: Stack, count: number): number => 1 - (1 - clamp(count - stack.rank)) ** 3;

/** The saw-toothed shed at the foot of a stack. */
function shed(pen: Pen, stack: Stack, built: number, tones: Tones, windowed: boolean): void {
  const height = (stack.width * 1.7 + chance(stack.rank + 5) * 12) * built;
  const tooth = stack.width * 1.25;
  const left = stack.x - tooth * (stack.rank % 2 === 0 ? 0.4 : 2.6);
  shape(
    pen,
    [
      [left, 2],
      [left, -height],
      [left + tooth, -height - tooth * 0.55],
      [left + tooth, -height],
      [left + tooth * 2, -height - tooth * 0.55],
      [left + tooth * 2, -height],
      [left + tooth * 3, -height - tooth * 0.55],
      [left + tooth * 3, 2],
    ],
    tones.ink,
    0.3,
    stack.rank,
  );
  if (!windowed) return;
  for (let pane = 0; pane < 4; pane += 1) {
    box(pen, left + tooth * (0.2 + pane * 0.72), -height + 4, tooth * 0.34, Math.min(8, height * 0.34), tones.cut, 0);
  }
}

function stackShape(pen: Pen, stack: Stack, built: number, tones: Tones): void {
  const { x, width } = stack;
  const height = stack.height * built;
  shape(
    pen,
    [
      [x - width * 0.62, 2],
      [x - width * 0.38, -height],
      [x + width * 0.38, -height],
      [x + width * 0.62, 2],
    ],
    tones.ink,
    0.2,
    stack.rank,
  );
  box(pen, x - width * 0.55, -height, width * 1.1, width * 0.5, tones.ink, 0.1);
  if (width < 5) return;
  box(pen, x - width * 0.5, -height + width * 0.85, width, width * 0.2, tones.ink, 0.1);
  const bands: Gouge[] = [];
  for (let y = -height + width * 1.6; y < -6; y += 6.6) bands.push([x - width * 0.3, y, width * 0.36, 0.45]);
  cuts(pen, tones.cut, bands);
}

function row(pen: Pen, depth: Depth, count: number, tones: Tones): void {
  for (const stack of depth.stacks) {
    const built = builtOf(stack, count);
    if (built <= 0) continue;
    stackShape(pen, stack, built, tones);
    // The thinnest ones stand behind roofs that the others already give.
    if (depth.name !== 'far') shed(pen, stack, built, tones, depth.name === 'near');
  }
}

function plumes(pen: Pen, depth: Depth, look: Look): void {
  const smoking = look.is('smoking');
  if (smoking <= 0) return;
  for (const stack of depth.stacks) {
    const built = builtOf(stack, look.count);
    if (built <= 0) continue;
    const plume = {
      x: stack.x,
      y: -stack.height * built,
      puffs: depth.puffs,
      size: stack.width * (depth.puffs > 3 ? 1.15 : 1.4),
      rise: stack.height * 0.28 + 20,
      wind: 28 + stack.width * 3,
      seed: stack.rank + 1,
    };
    smoke(pen, plume, look.time + stack.rank * 3, depth.smoke, smoking * built * 0.82);
  }
}

export const chimneys: DrawThing = (pen, look) => {
  const { count, tones } = look;
  for (const depth of DEPTHS) {
    plumes(pen, depth, look);
    pen.save();
    pen.fade(depth.strength);
    if (Number.isInteger(count)) {
      pen.sprite(
        `chimneys ${depth.name} ${count} ${tones.ink}`,
        { left: -232, top: -170, width: 464, height: 174 },
        look.detail,
        (sheet) => row(sheet, depth, count, tones),
      );
    } else row(pen, depth, count, tones);
    pen.restore();
  }
};
