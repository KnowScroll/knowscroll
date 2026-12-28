import type { Pen } from '../pen/pen.js';

/** How a ready part of a bench is right now. A drawing reads this and nothing else. */
export interface PieceLook {
  /** The box it fills, in stage units. A piece with a `ratio` in the catalogue always gets a box of that ratio. */
  readonly width: number;
  readonly height: number;
  /** Seconds, for the small motion that never stops. It stands still for a reader who asked for no motion. */
  readonly time: number;
  /** How far it is in a state, from 0 to 1. Draw the way between two states, not only the two ends. */
  readonly is: (state: string) => number;
  /** It is the one yellow thing of the story. Only then is its body or its light `YELLOW`. */
  readonly thread: boolean;
  /** A fixed number for this part, so that two of a kind are not twins. */
  readonly seed: number;
}

/**
 * Draws one part in the middle of its box: 0,0 is the middle, x runs from -width/2 to width/2, y from -height/2 to height/2 with down
 * positive. It fills the box. Line widths are in stage units and do not grow with the box.
 */
export type DrawPiece = (pen: Pen, look: PieceLook) => void;
