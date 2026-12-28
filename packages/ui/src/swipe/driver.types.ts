import type { Neighbours } from './neighbour';
import type { Finger, Offset, Size, SwipeStart } from './swipe';
import type { Move, Way, Ways } from './ways';

/** What moves: the platform's own way to put it somewhere and to slide it. */
export interface Picture {
  readonly size: () => Size;
  /** Where it is drawn now, also in the middle of a slide. */
  readonly at: () => Offset;
  readonly put: (offset: Offset) => void;
  /** Slides it from `from`, or from where it is. A new slide replaces the one before it, and `done` of that one is not called. */
  readonly slide: (to: Offset, ms: number, options?: { readonly from?: Offset; readonly done?: () => void }) => void;
}

/** A word beside the picture, on the side it moves away from. `clear` goes from 0 to 1. */
export interface Told {
  readonly way: Way;
  readonly word: string;
  readonly isEdge: boolean;
  readonly clear: number;
}

export interface SwipeSettings {
  readonly ways: Ways;
  readonly enabled: boolean;
  /** Reduced motion: nothing slides, and everything still works. */
  readonly still: boolean;
  /** The next one takes the place of this one inside the same frame, so it must wait until this one is out of sight. */
  readonly swapsInPlace: boolean;
  /** What comes in beside the picture. A way without one shows its word in the empty room. */
  readonly beside: Neighbours;
  readonly onMove: (move: Move) => void;
  /** The person knows now that there are parts: the picture leaned to the next one, or they went to one. Absent for whoever knew. */
  readonly onHint: (() => void) | undefined;
  /** How far a pull has got, from 0 to 1, for a meter; `undefined` when there is none. */
  readonly onFollow: ((way: Way | undefined, share: number) => void) | undefined;
}

/** Which neighbour is there now, and beside which picture. */
export interface Beside {
  readonly way: Way;
  readonly of: string;
}

/** What the driver has drawn: the word, and the neighbour. Both are called only when something changes or may have changed. */
export interface Drawing {
  readonly tell: (told: Told | undefined) => void;
  readonly show: (beside: Beside | undefined) => void;
}

export interface SwipeDriver {
  /** What it moves, once that is there. */
  readonly place: (picture: Picture) => void;
  /** The newest settings; it follows no finger before it has them. */
  readonly update: (settings: SwipeSettings) => void;
  readonly begin: (start: SwipeStart) => void;
  readonly move: (finger: Finger) => void;
  readonly release: (finger: Finger) => void;
  /** Forgets the finger: a second one came, the browser took it, or a sheet opened. */
  readonly drop: () => void;
  readonly isFollowing: () => boolean;
  /** The picture is still on its way to its place, or leans. */
  readonly isAway: () => boolean;
  readonly holdsPage: () => boolean;
  /** The same move without a finger: a key, or an action of a screen reader. */
  readonly go: (way: Way) => void;
  /** What is in the frame is new: this one. */
  readonly arrive: (itemKey: string) => void;
  /** Leans to the next part once, if the person leaves it alone for a moment. */
  readonly hint: () => void;
  readonly stopHint: () => void;
  /** The person is busy: a finger, the wheel or a key. No hint on this picture any more. */
  readonly leaveBe: () => void;
  readonly stop: () => void;
}
