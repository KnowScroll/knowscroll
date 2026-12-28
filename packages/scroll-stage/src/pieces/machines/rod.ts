import { cuts, type Spot } from '../../pen/marks.js';
import { chance } from '../../pen/numbers.js';
import type { Pen } from '../../pen/pen.js';
import type { DrawPiece } from '../look.js';
import { cutColour, edged } from '../rim.js';
import { alongLonger, circle, pierced, pin } from './metal.js';

interface Half {
  /** -1 for the half at the left, 1 for the half at the right. */
  readonly way: -1 | 1;
  readonly eye: number;
  readonly radius: number;
  /** Half the thickness of the bar. */
  readonly bar: number;
  /** How far from the eye the bar ends, and whether the end is broken off. */
  readonly length: number;
  readonly torn: boolean;
}

/** One half of the rod, drawn from its eye at 0,0 towards the middle. */
function half(pen: Pen, { way, eye, radius, bar, length, torn }: Half, thread: boolean, seed: number): void {
  const inward = -way;
  const end = inward * length;
  const jag = (index: number): number => (torn ? inward * (chance(seed + index) - 0.6) * bar * 1.8 : 0);
  const shaft: readonly Spot[] = [
    [inward * radius * 0.5, -bar * 1.25],
    [inward * radius * 1.8, -bar],
    [end + jag(1), -bar],
    ...(torn
      ? ([
          [end + jag(2) - inward * 2, -bar * 0.3],
          [end + jag(3) + inward * 2, bar * 0.3],
        ] as const)
      : []),
    [end + jag(4), bar],
    [inward * radius * 1.8, bar],
    [inward * radius * 0.5, bar * 1.25],
  ];
  edged(pen, shaft, thread, seed);
  if (length > radius * 3)
    cuts(pen, cutColour(thread), [
      [inward > 0 ? radius * 1.6 : -length + bar, -bar * 0.45, length - radius * 1.6 - bar, Math.min(1.2, bar * 0.3)],
    ]);
  pierced(pen, circle(0, 0, radius), [circle(0, 0, radius * 0.45)], thread);
  if (eye > 7) pin(pen, 0, 0, radius * 0.45, thread);
}

/** The bar in one piece, so that there is no seam in its middle. */
function whole(pen: Pen, reach: number, eye: number, bar: number, thread: boolean, seed: number): void {
  edged(
    pen,
    [
      [-reach, -bar * 1.25],
      [-reach + eye * 1.8, -bar],
      [reach - eye * 1.8, -bar],
      [reach, -bar * 1.25],
      [reach, bar * 1.25],
      [reach - eye * 1.8, bar],
      [-reach + eye * 1.8, bar],
      [-reach, bar * 1.25],
    ],
    thread,
    seed,
  );
  if (reach > eye * 2)
    cuts(pen, cutColour(thread), [
      [-reach + eye * 1.6, -bar * 0.45, (reach - eye * 1.6) * 2, Math.min(1.3, bar * 0.3)],
    ]);
  for (const way of [-1, 1] as const) {
    pierced(pen, circle(way * reach, 0, eye), [circle(way * reach, 0, eye * 0.45)], thread);
    if (eye > 7) pin(pen, way * reach, 0, eye * 0.45, thread);
  }
}

/** A round bar with a forged eye at each end; broken, it parts in the middle and the two halves sag. */
export const drawRod: DrawPiece = (pen, look) => {
  const { thread, seed, is } = look;
  alongLonger(pen, look, (long, short) => {
    const eye = Math.min(short / 2 - 0.8, 13, long * 0.2);
    const bar = Math.max(1.2, Math.min(eye * 0.55, 6));
    const broken = is('broken');
    const reach = long / 2 - eye - 0.8;
    const gap = broken * Math.min(16, reach * 0.3);
    // The halves sag about their eyes, as far as the box lets them.
    const sag = broken * Math.min(0.28, Math.asin(Math.min(1, Math.max(0, short / 2 - bar) / Math.max(1, reach))));
    if (broken <= 0.01) {
      whole(pen, reach, eye, bar, thread, seed);
      return;
    }
    for (const way of [-1, 1] as const) {
      pen.save();
      pen.translate(way * reach, 0);
      pen.rotate(-way * sag);
      half(pen, { way, eye, radius: eye, bar, length: reach - gap / 2, torn: true }, thread, seed + way);
      pen.restore();
    }
  });
};
