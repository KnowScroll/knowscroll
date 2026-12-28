import { curve, line } from '../../pen/marks.js';
import type { Pen } from '../../pen/pen.js';
import { CREAM, YELLOW, YELLOW_RGB } from '../../pen/tones.js';
import type { Flame } from '../flame.js';
import type { Look } from '../look.js';

/** A boat at this moment of its voyage. */
export interface Voyage {
  readonly look: Look;
  /** 0 whole, 1 broken up: masts come down, sails tear and the hull parts. */
  readonly wreck: number;
  /** Where the oars or the paddle wheel are in their turn, in radians. */
  readonly stroke: number;
}

/** One kind of boat. It faces right, its keel on 0, and is at most 140 long and 92 high. */
export interface Ship {
  /** Everything that floats: masts, hull, oars, crew, in the order they cover each other. */
  readonly draw: (pen: Pen, voyage: Voyage) => void;
  /** Smoke and spray, which do not break or burn with the hull. */
  readonly air?: (pen: Pen, voyage: Voyage) => void;
  /** Where the hull parts when it is wrecked. */
  readonly breakAt: number;
  readonly fires: readonly [Flame, ...Flame[]];
}

/** The flag of a boat flies against the way it goes. It is the yellow thing of the story when the boat is. */
export function pennant(pen: Pen, x: number, y: number, long: number, { time, thread, tones }: Look): void {
  const wave = Math.sin(time * 4 + x) * long * 0.12;
  if (thread) pen.glow(x - long / 2, y + 2, long * 2.2, YELLOW_RGB, 0.45);
  curve(pen, [
    [x, y],
    [x - long * 0.5, y + 1 + wave],
    [x - long, y + 2.6 - wave],
    [x - long * 0.62, y + 3.8],
    [x - long * 1.04, y + 6.6 - wave],
    [x - long * 0.5, y + 6 + wave * 0.6],
    [x, y + 6.4],
  ]);
  pen.stroke(tones.ink, 1.3);
  pen.fill(thread ? YELLOW : CREAM);
}

/** A staff with a flag on it. */
export function flagstaff(pen: Pen, x: number, foot: number, height: number, look: Look): void {
  line(
    pen,
    [
      [x, foot],
      [x - height * 0.08, foot - height],
    ],
    look.tones.ink,
    1.5,
  );
  pennant(pen, x - height * 0.08, foot - height, height * 0.55, look);
}
