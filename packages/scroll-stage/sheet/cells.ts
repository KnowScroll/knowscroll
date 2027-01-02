import type { CanvasPen } from '../src/pen/canvas-pen.js';

/** One small picture of a sheet. */
export interface Cell {
  readonly name: string;
  readonly width: number;
  readonly height: number;
  /** Draws with 0,0 at the bottom left of the cell. */
  readonly draw: (pen: CanvasPen) => void;
}
