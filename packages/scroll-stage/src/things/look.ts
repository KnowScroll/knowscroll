import type { Pen } from '../pen/pen.js';
import type { Tones } from '../pen/tones.js';

/** How a thing is right now. A drawing reads this and nothing else. */
export interface Look {
  /** Seconds, for the small motion that never stops: smoke, water, a flame. It stands still for a reader who asked for no motion. */
  readonly time: number;
  /**
   * How far the thing is in a state, from 0 to 1. While a lamp goes from `dark` to `lit`, `is('dark')` falls as `is('lit')` rises.
   * Draw the way between, not only the two ends.
   */
  readonly is: (state: string) => number;
  /** The kind of it, from the looks in the catalogue; '' when it has none. */
  readonly look: string;
  /** How many of it, for the things that can be counted; not a whole number while it grows. */
  readonly count: number;
  /** The word on its sign, or ''. */
  readonly sign: string;
  /** It is the one yellow thing of the story. Only then may its light be `YELLOW`; otherwise its light is `CREAM`. */
  readonly thread: boolean;
  /** How much it is travelling now, 0 to 1, and how far it has come in its own units: for legs, wheels and oars. */
  readonly moving: number;
  readonly travelled: number;
  /** How much larger than its natural size it is seen. Give it to `pen.sprite`, so that a large thing is drawn finely. */
  readonly detail: number;
  readonly tones: Tones;
  /** A fixed number for this thing, so that two people in one picture are not twins. */
  readonly seed: number;
  /** The year the scene plays in, when it gives one: a mixed crowd is made of the people of that time. */
  readonly year?: number | undefined;
}

/**
 * Draws one thing at its natural size: its foot in the middle at 0,0, up is negative. It fills the size the catalogue gives it. Things
 * that rest in the air or on water also stand on 0,0, with their lowest point.
 */
export type DrawThing = (pen: Pen, look: Look) => void;
