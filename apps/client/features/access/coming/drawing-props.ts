import type { Shape } from './shapes';

export interface DrawingProps {
  /** The picture after this many more seconds, at this size. */
  readonly draw: (seconds: number, width: number, height: number) => readonly Shape[];
  /** Whether it moves. Otherwise it is drawn once and stands still. */
  readonly running: boolean;
}
