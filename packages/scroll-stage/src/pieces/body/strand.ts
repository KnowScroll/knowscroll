import type { Spot } from '../../pen/marks.js';
import { chance, clamp, ease, TAU } from '../../pen/numbers.js';
import type { Pen } from '../../pen/pen.js';
import { CREAM, INK, PAPER, RUST, WATER, YELLOW, YELLOW_RGB } from '../../pen/tones.js';
import type { DrawPiece, PieceLook } from '../look.js';
import { inked } from '../nature/edge.js';
import { along } from './along.js';

interface Twist {
  readonly long: number;
  readonly half: number;
  readonly wave: number;
  readonly turn: number;
  /** From here to the right the two threads have come apart. */
  readonly split: number;
  readonly open: number;
}

/** Where one of the two threads is at x, and whether it is on the near side there. */
function threadAt({ half, wave, turn, split, open }: Twist, which: -1 | 1, x: number): { y: number; near: boolean } {
  const angle = (x / wave) * TAU + turn;
  const apart = open * ease(split - wave * 0.3, split + wave * 0.45, x);
  const twisted = Math.sin(angle) * half * which;
  return { y: twisted * (1 - apart) + which * half * apart, near: Math.cos(angle) * which > 0 || apart > 0.5 };
}

/** The stretches of one thread that lie near, or far. */
function stretches(twist: Twist, which: -1 | 1, near: boolean): Spot[][] {
  const found: Spot[][] = [];
  let run: Spot[] = [];
  const steps = Math.max(12, Math.round(twist.long / 4));
  for (let step = 0; step <= steps; step += 1) {
    const x = -twist.long / 2 + (step / steps) * twist.long;
    const here = threadAt(twist, which, x);
    if (here.near === near) run.push([x, here.y]);
    else if (run.length > 0) {
      run.push([x, here.y]);
      found.push(run);
      run = [];
    }
  }
  if (run.length > 1) found.push(run);
  return found;
}

function strip(pen: Pen, twist: Twist, near: boolean, thick: number, thread: boolean): void {
  for (const which of [-1, 1] as const) {
    const colour = thread ? YELLOW : which < 0 ? CREAM : WATER;
    for (const run of stretches(twist, which, near)) {
      pen.beginPath();
      run.forEach(([x, y], index) => (index === 0 ? pen.moveTo(x, y) : pen.lineTo(x, y)));
      inked(pen, thick + 2);
      pen.stroke(colour, thick - 1.4);
    }
  }
}

/** The rungs between the two threads; where they have parted each keeps its own half. */
function rungs(pen: Pen, twist: Twist, { seed, thread }: PieceLook): void {
  const step = clamp(twist.wave / 8, 6, 13);
  for (let x = -twist.long / 2 + step / 2; x < twist.long / 2; x += step) {
    const [one, two] = [threadAt(twist, -1, x).y, threadAt(twist, 1, x).y];
    const parted = twist.open * ease(twist.split - twist.wave * 0.3, twist.split + twist.wave * 0.45, x) > 0.25;
    const pair = chance(Math.round(x / step) + seed) > 0.5;
    const colours = pair ? [RUST, CREAM] : [CREAM, RUST];
    for (const [from, other, colour] of [
      [one, two, colours[0]],
      [two, one, colours[1]],
    ] as const) {
      const reach = parted ? (from < other ? 1 : -1) * Math.min(Math.abs(other - from) * 0.3, 8) : (other - from) / 2;
      pen.beginPath();
      pen.moveTo(x, from);
      pen.lineTo(x, from + reach);
      inked(pen, thread ? 2 : 3, colour ?? CREAM, thread ? INK : PAPER);
    }
  }
}

function helix(pen: Pen, long: number, thick: number, look: PieceLook): void {
  const { time, seed, thread } = look;
  const open = look.is('open');
  const half = thick / 2 - 6;
  const twist: Twist = {
    long: long - 8,
    half,
    wave: clamp(half * 3.6, 46, Math.max(46, long * 0.8)),
    turn: seed + time * 0.5,
    split: long / 2 - open * long * 0.58,
    open: clamp(open * 1.6),
  };
  const width = clamp(thick * 0.12, 4.4, 8);
  if (thread) pen.glow(0, 0, long * 0.4, YELLOW_RGB, 0.35);
  strip(pen, twist, false, width, thread);
  rungs(pen, twist, look);
  strip(pen, twist, true, width, thread);
}

/** The double thread of DNA along the longer side of its box. Open, it comes apart from the right end. */
export const drawStrand: DrawPiece = (pen, look) => along(pen, look, (long, thick) => helix(pen, long, thick, look));
