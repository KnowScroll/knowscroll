import { curve, line, type Spot } from '../../pen/marks.js';
import { TAU } from '../../pen/numbers.js';
import type { DrawPiece } from '../look.js';
import { bodyColour, cutColour, edged, RIM } from '../rim.js';
import { circle, pierced, rimColour } from './metal.js';

/** A forged hook with its eye at the top: the shank, the round of the bend and the point that comes up again. */
export const drawHook: DrawPiece = (pen, { width, height, thread, seed }) => {
  const [top, foot] = [-height / 2, height / 2];
  const eye = width * 0.2;
  const thick = width * 0.19;
  const radius = width * 0.5 - thick / 2 - RIM - width * 0.02;
  const middle = foot - radius - thick / 2 - RIM;
  const shank = radius;
  /** The line down the middle of the iron, and how thick it is there. */
  const spine: readonly (readonly [x: number, y: number, thick: number])[] = [
    [shank * 0.1, top + eye * 1.7, thick * 0.6],
    [shank * 0.1, top + eye * 2.4, thick * 0.66],
    [shank, Math.min(middle - radius * 0.7, top + height * 0.44), thick * 0.86],
    ...Array.from({ length: 9 }, (_, index) => {
      const angle = (index / 8) * TAU * 0.56;
      return [
        Math.cos(angle) * radius,
        middle + Math.sin(angle) * radius,
        thick * (1.06 - (index > 5 ? (index - 5) * 0.18 : 0)),
      ] as const;
    }),
    [-radius * 0.93, middle - radius * 0.5, thick * 0.24],
    [-radius * 0.72, middle - radius * 0.86, 0],
  ];
  const sides = ([1, -1] as const).map((way) =>
    spine.map(([x, y, wide], index): Spot => {
      const [bx, by] = spine[Math.max(0, index - 1)] ?? [x, y];
      const [ax, ay] = spine[Math.min(spine.length - 1, index + 1)] ?? [x, y];
      const length = Math.hypot(ax - bx, ay - by) || 1;
      return [x - (way * (ay - by) * wide) / 2 / length, y + (way * (ax - bx) * wide) / 2 / length];
    }),
  );
  const outline = [...sides[0]!, ...sides[1]!.reverse()];
  curve(pen, outline);
  pen.stroke(rimColour(thread), RIM * 2);
  curve(pen, outline);
  pen.fill(bodyColour(thread));
  // Light runs down the inner side of the shank and round the bend.
  if (width > 14)
    line(
      pen,
      spine.slice(1, 8).map(([x, y, wide]) => [x - wide * 0.2, y] as const),
      cutColour(thread),
      Math.min(1.3, thick * 0.16),
    );
  pierced(pen, circle(shank * 0.1, top + eye + RIM, eye), [circle(shank * 0.1, top + eye + RIM, eye * 0.52)], thread);
  edged(
    pen,
    [
      [shank * 0.1 - thick * 0.6, top + eye * 1.85],
      [shank * 0.1 + thick * 0.6, top + eye * 1.85],
      [shank * 0.1 + thick * 0.6, top + eye * 2.4],
      [shank * 0.1 - thick * 0.6, top + eye * 2.4],
    ],
    thread,
    seed,
  );
};
