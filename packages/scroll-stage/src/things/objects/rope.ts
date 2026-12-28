import { dot, line, type Spot } from '../../pen/marks.js';
import { ramp } from '../../pen/numbers.js';
import type { Pen } from '../../pen/pen.js';
import { INK, PAPER, WARM } from '../../pen/tones.js';
import { cord, faded, stuffOf, threadGlow, type Stuff } from '../kit.js';
import type { DrawThing } from '../look.js';

const THICK = 6;

/** A length of laid rope along `spots`: a dark edge, its body, and the twist of its strands. */
function length(pen: Pen, spots: readonly Spot[], stuff: Stuff, thick = THICK): void {
  cord(pen, spots, INK, thick + 2.2);
  cord(pen, spots, stuff.thread ? stuff.body : INK, thick);
  // The strands: short pale slashes across it at even steps.
  const mark = stuff.thread ? INK : WARM[1];
  for (let index = 1; index < spots.length; index += 1) {
    const [ax, ay] = spots[index - 1]!;
    const [bx, by] = spots[index]!;
    const run = Math.hypot(bx - ax, by - ay);
    const [dx, dy] = [(bx - ax) / run, (by - ay) / run];
    for (let step = 2; step < run; step += 4.2) {
      const [x, y] = [ax + dx * step, ay + dy * step];
      line(
        pen,
        [
          [x - dx * 1.4 + dy * thick * 0.34, y - dy * 1.4 - dx * thick * 0.34],
          [x + dx * 1.4 - dy * thick * 0.34, y + dy * 1.4 + dx * thick * 0.34],
        ],
        mark,
        0.9,
      );
    }
  }
}

/** A ring of rope seen from a little above. */
function loop(y: number, wide: number, high: number): readonly Spot[] {
  return Array.from({ length: 17 }, (_, step) => {
    const angle = Math.PI * 1.5 + (step / 16) * Math.PI * 2;
    return [Math.cos(angle) * wide, y + Math.sin(angle) * high] as const;
  });
}

/** A flat coil, ring upon ring, with the free end running off along the ground. */
function coiled(pen: Pen, stuff: Stuff): void {
  for (const [y, wide, high] of [
    [-9, 34, 9],
    [-15, 31, 8.4],
    [-21, 28, 8],
  ] as const)
    length(pen, loop(y, wide, high), stuff);
  length(
    pen,
    [
      [-26, -23],
      [-12, -28],
      [6, -26],
      [24, -18],
      [32, -8],
      [40, -4],
      [43, -5],
    ],
    stuff,
  );
  whip(pen, [43, -5], -0.3, stuff);
}

/** The bound end of a rope, with a few fibres coming out of it. */
function whip(pen: Pen, [x, y]: Spot, angle: number, stuff: Stuff, frayed = false): void {
  const [dx, dy] = [Math.cos(angle), Math.sin(angle)];
  if (frayed) {
    for (const spread of [-0.7, -0.3, 0.05, 0.4, 0.8]) {
      const reach = 8 + Math.abs(spread) * 3;
      cord(
        pen,
        [
          [x, y],
          [x + Math.cos(angle + spread * 0.6) * reach * 0.6, y + Math.sin(angle + spread * 0.6) * reach * 0.6],
          [x + Math.cos(angle + spread) * reach, y + Math.sin(angle + spread) * reach],
        ],
        stuff.thread ? stuff.mid : INK,
        1.2,
      );
    }
    return;
  }
  line(
    pen,
    [
      [x - dx * 3 - dy * 4, y - dy * 3 + dx * 4],
      [x - dx * 3 + dy * 4, y - dy * 3 - dx * 4],
    ],
    stuff.thread ? INK : PAPER,
    1.6,
  );
  dot(pen, x + dx * 1.4, y + dy * 1.4, 2, stuff.thread ? stuff.body : INK);
}

/** An iron ring on a stake, which holds one end. The pull of the rope drags its head inward by `bend`. */
function stake(pen: Pen, x: number, bend: number): void {
  const inward = -Math.sign(x) * bend;
  line(
    pen,
    [
      [x, 0],
      [x + inward, -38],
    ],
    INK,
    5,
  );
  line(
    pen,
    [
      [x - 1, -4],
      [x - 1 + inward * 0.6, -26],
    ],
    PAPER,
    0.6,
  );
}

/** Strung tight between two stakes; `snapped` lets the two ends fall with frayed strands. */
function strung(pen: Pen, stuff: Stuff, snapped: number, time: number): void {
  const bend = 6 * (1 - snapped);
  const held = 42 - bend;
  for (const x of [-42, 42]) stake(pen, x, bend);
  if (snapped <= 0.02) {
    // Under strain it hums, and a few fibres have begun to start.
    const hum = Math.sin(time * 9) * 0.6;
    length(
      pen,
      [
        [-held, -34],
        [-18, -33.8 + hum],
        [0, -33.6 + hum * 1.6],
        [18, -33.8 + hum],
        [held, -34],
      ],
      stuff,
      4.6,
    );
    for (const [x, rise] of [
      [-7, 4],
      [2, 6],
      [10, 3],
    ] as const)
      line(
        pen,
        [
          [x, -35.6 + hum],
          [x + 1.8, -37 - rise],
        ],
        stuff.thread ? stuff.mid : INK,
        0.9,
      );
  } else {
    const drop = snapped * snapped;
    for (const side of [-1, 1]) {
      const end: Spot = [side * (1 + snapped * (side < 0 ? 12 : 8)), -33 + drop * 30];
      const spots: readonly Spot[] = [
        [side * held, -34],
        [side * 27, -31 + drop * 15],
        [side * 17, -32 + drop * 27],
        end,
      ];
      length(pen, spots, stuff);
      whip(pen, end, side < 0 ? -0.2 + drop * 0.1 : Math.PI + 0.2, stuff, true);
    }
    faded(pen, Math.sin(Math.min(1, snapped) * Math.PI), () => {
      for (const [x, y] of [
        [-6, -44],
        [2, -48],
        [9, -42],
      ] as const)
        line(
          pen,
          [
            [x * 0.6, y + 7],
            [x, y],
          ],
          INK,
          1.5,
        );
    });
  }
  for (const side of [-1, 1]) {
    pen.beginPath();
    pen.arc(side * held, -34, 4.4, 0, Math.PI * 2);
    pen.stroke(stuff.thread ? stuff.body : INK, 5);
    pen.stroke(stuff.thread ? INK : WARM[1], 0.8);
  }
}

/** A rope: coiled on the ground, drawn taut between two stakes, or parted in the middle. */
export const rope: DrawThing = (pen, look) => {
  const stuff = stuffOf(look);
  const taut = look.is('taut');
  const broken = look.is('broken');
  const strungShare = Math.min(1, taut + broken);
  threadGlow(pen, stuff, 0, -22, 54);
  faded(pen, 1 - ramp(0.3, 0.7, strungShare), () => coiled(pen, stuff));
  faded(pen, ramp(0.3, 0.7, strungShare), () => strung(pen, stuff, ramp(0, 1, broken), look.time));
};
