import { dot, line, type Spot } from '../../pen/marks.js';
import { mix } from '../../pen/numbers.js';
import type { Pen } from '../../pen/pen.js';
import { INK, PAPER } from '../../pen/tones.js';
import { cord, faded, turned, type Stuff } from '../kit.js';
import { length, whip } from './rope-lay.js';

/** Far above any picture: nobody sees where the rope comes from. */
const ABOVE = -640;
/** Where the rope is bound into the eye of the hook, and where it frays and is cut. */
const KNOT = -24;
const WEAK = -40;

export interface Hung {
  /** How far its strands have parted, and how far it is through. */
  readonly fraying: number;
  readonly cut: number;
  readonly time: number;
}

/** An iron hook under its thimble, its point turned up again. The eye is at 0,0. */
function hook(pen: Pen, stuff: Stuff): void {
  const bend: readonly Spot[] = [
    [0, 3],
    [0.4, 8],
    [6.6, 11.4],
    [7, 17.4],
    [1, 21],
    [-6.4, 17.6],
    [-7, 11.6],
  ];
  cord(pen, bend, INK, 6.4);
  if (stuff.thread) cord(pen, bend, stuff.body, 4);
  line(
    pen,
    [
      [-7, 11.6],
      [-6.4, 8.4],
    ],
    INK,
    2.4,
  );
  line(
    pen,
    [
      [3.6, 10.8],
      [5.4, 14.6],
    ],
    stuff.thread ? PAPER : stuff.light,
    0.8,
  );
  pen.beginPath();
  pen.arc(0, 0.4, 3.6, 0, Math.PI * 2);
  pen.stroke(INK, 3.2);
  dot(pen, 0, 0.4, 1, stuff.thread ? stuff.body : PAPER);
}

/** The serving of thin line that binds the rope round the eye. */
function binding(pen: Pen, y: number, stuff: Stuff): void {
  for (let turn = 0; turn < 4; turn += 1)
    line(
      pen,
      [
        [-4.4, y - 8 + turn * 2.2],
        [4.4, y - 8.8 + turn * 2.2],
      ],
      stuff.thread ? INK : PAPER,
      0.9,
    );
}

/** Some strands gone and sticking out, the rest drawn thin: it will not hold long. */
function parting(pen: Pen, x: number, share: number, stuff: Stuff, time: number): void {
  const thin = 6 - share * 4;
  length(
    pen,
    [
      [x, WEAK - 8],
      [x + 0.6, WEAK],
      [x, WEAK + 8],
    ],
    stuff,
    thin,
  );
  faded(pen, share, () => {
    for (const [side, rise, reach] of [
      [-1, -7, 10],
      [1, -5, 11],
      [-1, 4, 8],
      [1, 7, 9],
      [-1, -1, 12],
    ] as const) {
      const shiver = Math.sin(time * 7 + rise) * 0.7;
      const root: Spot = [x + side, WEAK + rise];
      cord(
        pen,
        [root, [x + side * reach * 0.6, WEAK + rise - 1.6], [x + side * reach, WEAK + rise + 2.6 + shiver]],
        stuff.thread ? stuff.mid : INK,
        1.3,
      );
    }
  });
}

/**
 * The long straight fall of it, from out of sight down to `end`, bending to `sway` at the bottom. Its points are evenly spaced: a
 * curve through one far point and several near ones would loop where they meet.
 */
function fall(end: number, sway: number): readonly Spot[] {
  const steps = Math.ceil((end - ABOVE) / 24);
  return Array.from({ length: steps + 1 }, (_, step): Spot => {
    const y = mix(ABOVE, end, step / steps);
    return [sway * Math.max(0, 1 - (end - y) / 60), y];
  });
}

/** The end that is still held from above: it swings a little, free of its weight. */
function upperEnd(pen: Pen, stuff: Stuff, cut: number, time: number): void {
  const swing = Math.sin(time * 1.6) * 3 * cut;
  const end: Spot = [swing + 4 * cut, WEAK - 6 * cut];
  length(pen, [...fall(WEAK - 30, 0), [swing * 0.4, WEAK - 18], end], stuff);
  whip(pen, end, Math.PI / 2 - swing * 0.03, stuff, true);
}

/** The hook and what is left on it, fallen over on the ground. */
function fallen(pen: Pen, stuff: Stuff, cut: number): void {
  turned(pen, mix(0, 8, cut), mix(KNOT, -7.6, cut), -1.35 * cut, () => hook(pen, stuff));
  const tail: readonly Spot[] = [
    [mix(0, 6, cut), mix(KNOT - 3, -7, cut)],
    [mix(0, -6, cut), mix(KNOT - 9, -4, cut)],
    [mix(0, -18, cut), mix(KNOT - 13, -8, cut)],
    [mix(0, -28, cut), mix(WEAK + 4, -3.6, cut)],
    [mix(0, -40, cut), mix(WEAK, -5, cut)],
  ];
  length(pen, tail, stuff);
  whip(pen, tail[4]!, mix(-Math.PI / 2, Math.PI + 0.1, cut), stuff, true);
}

/** A rope from above with a hook at its end: whole, parting, or cut through, its lower end on the ground. */
export function hung(pen: Pen, stuff: Stuff, { fraying, cut, time }: Hung): void {
  if (cut > 0.02) {
    upperEnd(pen, stuff, cut, time);
    fallen(pen, stuff, cut);
    return;
  }
  const sway = Math.sin(time * 1.3) * 0.8;
  const parted = Math.min(1, fraying);
  if (parted <= 0.02) length(pen, fall(KNOT, sway), stuff);
  else {
    length(pen, fall(WEAK - 8, sway * 0.6), stuff);
    parting(pen, sway * 0.6, parted, stuff, time);
    length(
      pen,
      [
        [sway * 0.6, WEAK + 8],
        [sway, KNOT],
      ],
      stuff,
    );
  }
  turned(pen, sway, KNOT, 0, () => {
    hook(pen, stuff);
    binding(pen, 0, stuff);
  });
}
