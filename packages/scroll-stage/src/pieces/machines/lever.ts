import { cuts, type Spot } from '../../pen/marks.js';
import type { DrawPiece } from '../look.js';
import { cutColour, edged, RIM } from '../rim.js';
import { alongLonger, circle, hatch, pierced, pin } from './metal.js';

/** A long beam, thickest at the pin in its middle, with a hole at each end for what it moves. */
export const drawLever: DrawPiece = (pen, look) => {
  const { thread } = look;
  alongLonger(pen, look, (long, short) => {
    const boss = Math.max(2, Math.min(short / 2 - RIM, 11));
    const thick = Math.max(1.4, Math.min(boss * 0.8, short / 2 - RIM));
    const end = thick * 0.68;
    const half = long / 2 - RIM;
    const beam: readonly Spot[] = [
      [-half + end, -end],
      [0, -thick],
      [half - end, -end],
      [half, -end * 0.4],
      [half, end * 0.4],
      [half - end, end],
      [0, thick],
      [-half + end, end],
      [-half, end * 0.4],
      [-half, -end * 0.4],
    ];
    const holes = end < 3 || long < 40 ? [] : [-1, 1].map((way) => circle(way * (half - end * 1.3), 0, end * 0.45));
    pierced(pen, beam, holes, thread);
    const ink = cutColour(thread);
    if (long > 50)
      cuts(pen, ink, [
        [-half + end * 3, -end * 0.35, half - end * 3 - boss, Math.min(1.3, end * 0.2), -thick / long],
        [boss, -thick * 0.45, half - end * 3 - boss, Math.min(1.3, end * 0.2), thick / long],
      ]);
    pierced(pen, circle(0, 0, boss), [], thread);
    pin(pen, 0, 0, boss * 0.7, thread);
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
