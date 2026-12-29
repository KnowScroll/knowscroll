import type { ReactNode, Ref } from 'react';
import type { Neighbour } from './neighbour';
import type { Move, Way, Ways } from './ways';

/** A neighbour that a frame can draw. `draw` is called when the picture leaves its place that way, never before. */
export interface DrawnNeighbour extends Neighbour {
  readonly draw: () => ReactNode;
}

export type DrawnNeighbours = Readonly<Partial<Record<Way, DrawnNeighbour | undefined>>>;

export interface SwipeHandle {
  /** The same move without a finger: a key, a screen reader's action. A direction that leads nowhere says so. */
  readonly go: (way: Way) => void;
}

export interface SwipeFrameProps {
  readonly children: ReactNode;
  /** Where each direction leads (`waysOf`). */
  readonly ways: Ways;
  readonly onMove: (move: Move) => void;
  /** What is in the frame. When it changes, the new one comes in from the side the last one left the room on. */
  readonly itemKey: string;
  /** What comes in beside the picture, for each way that has something to show. Without it a way has only its word. */
  readonly beside?: DrawnNeighbours | undefined;
  /**
   * It leans to the next part once, if the person leaves it alone, and then calls this; also when they go to a part by themselves.
   * Absent for a person who knows.
   */
  readonly onHint?: (() => void) | undefined;
  /** Off while a sheet is open, the next one is being opened, or the screen is not in front. */
  readonly enabled: boolean;
  /** The next one takes the place of this one inside this same frame, so it is asked for once this one is out of sight. */
  readonly swapsInPlace?: boolean;
  /** `area`: only a finger that goes down in a `SwipeArea` counts, so the controls around a video stay out of it. */
  readonly startsIn?: 'anywhere' | 'area';
  /** Web: a mouse drags too. Not where there are words to select. */
  readonly mouseDrags?: boolean;
  /** Web: a roll of the wheel is a swipe up or down. */
  readonly wheelTurns?: boolean;
  /** Android: a page in it keeps up and down for itself. The web sees that by itself. */
  readonly holdsPage?: boolean;
  /** Behind what moves. Without it the page around the frame shows through, which may be pale behind a dark video. */
  readonly ground?: string;
  /** The height of what floats over the foot of the frame (the tab bar), for the word of a swipe up to stand above it. */
  readonly foot?: number;
  readonly onFollow?: (way: Way | undefined, share: number) => void;
  readonly ref?: Ref<SwipeHandle>;
  readonly testID?: string;
}
