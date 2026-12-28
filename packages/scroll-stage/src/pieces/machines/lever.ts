import { cuts, type Spot } from '../../pen/marks.js';
import type { Pen } from '../../pen/pen.js';
import type { DrawPiece } from '../look.js';
import { cutColour, edged, RIM } from '../rim.js';
import { alongLonger, circle, hatch, pierced, pin } from './metal.js';

/** The wedge a beam rocks on, its point under the middle, standing on a small foot. */
function wedge(pen: Pen, under: number, high: number, thread: boolean): void {
  const wide = high * 0.95;
  const spots: readonly Spot[] = [
    [0, under - 1],
    [wide * 0.8, under + high - 3],
    [wide, under + high - 3],
    [wide, under + high],
    [-wide, under + high],
    [-wide, under + high - 3],
    [-wide * 0.8, under + high - 3],
  ];
  pierced(pen, spots, [], thread);
  cuts(pen, cutColour(thread), [[-wide * 0.16, under + high * 0.36, high * 0.44, 1, 2.05]]);
}

/** A straight beam with a hole at each end for what it moves, resting across a triangular pivot. */
export const drawLever: DrawPiece = (pen, look) => {
  const { thread } = look;
  alongLonger(pen, look, (long, short) => {
    const thick = Math.max(1.6, Math.min(7, short * 0.11));
    const high = Math.max(3, Math.min(short / 2 - thick - RIM, long * 0.16, 34));
    const half = long / 2 - RIM;
    wedge(pen, thick, high, thread);
    const beam: readonly Spot[] = [
      [-half, -thick],
      [half, -thick],
      [half, thick],
      [-half, thick],
    ];
    const holes = long < 40 ? [] : [-1, 1].map((way) => circle(way * (half - thick * 1.4), 0, thick * 0.55));
    pierced(pen, beam, holes, thread);
    if (long > 50)
      cuts(pen, cutColour(thread), [
        [-half + thick * 3, -thick * 0.45, half - thick * 5, Math.min(1.3, thick * 0.22)],
        [thick * 2, -thick * 0.45, half - thick * 5, Math.min(1.3, thick * 0.22)],
      ]);
    pin(pen, 0, 0, thick * 0.9, thread);
  });
};

/** A cast foot: two splayed legs and a brace, a base bolted down, and on top the bearing that something turns on. */
export const drawStand: DrawPiece = (pen, { width, height, thread, seed }) => {
  const [half, top, foot] = [width / 2 - RIM, -height / 2 + RIM, height / 2 - RIM];
  const bearing = Math.max(1.8, Math.min(8, width * 0.14, height * 0.12));
  const base = Math.max(2, Math.min(9, height * 0.14));
  const leg = Math.max(1.6, Math.min(10, width * 0.15));
  const neck = top + bearing;
  // The legs and the space between them are one casting.
  const frame: readonly Spot[] = [
    [-bearing * 0.9, neck],
    [bearing * 0.9, neck],
    [half * 0.86, foot - base],
    [half * 0.86 - leg, foot - base],
    [-half * 0.86 + leg, foot - base],
    [-half * 0.86, foot - base],
  ];
  const tall = foot - base - neck;
  const inner = (share: number): number => Math.max(0, bearing * 0.9 + (half * 0.86 - bearing * 0.9) * share - leg);
  const openings: (readonly Spot[])[] = [];
  if (tall > 30 && inner(1) > 5) {
    openings.push(
      [
        [0, neck + tall * 0.24],
        [inner(0.56), neck + tall * 0.56],
        [-inner(0.56), neck + tall * 0.56],
      ],
      [
        [-inner(0.68), neck + tall * 0.68],
        [inner(0.68), neck + tall * 0.68],
        [inner(1), foot - base],
        [-inner(1), foot - base],
      ],
    );
  }
  pierced(pen, frame, openings, thread);
  edged(
    pen,
    [
      [-half, foot - base],
      [half, foot - base],
      [half, foot],
      [-half, foot],
    ],
    thread,
    seed,
  );
  hatch(pen, -half, foot - base, half * 2, base, thread);
  if (tall > 40)
    cuts(pen, cutColour(thread), [[-bearing * 0.6, neck + 8, tall * 0.8, 1.1, Math.atan2(tall, -half * 0.8)]]);
  pierced(pen, circle(0, neck, bearing), [], thread);
  pin(pen, 0, neck, bearing * 0.72, thread);
};
