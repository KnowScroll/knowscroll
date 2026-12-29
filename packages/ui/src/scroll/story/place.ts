import type { Page } from './page';
import { controlsAfterScroll, controlsAtStart, controlsSet, type Controls } from './controls';

/** Where a glide goes, and the page that this was worked out on. */
export interface Aim {
  readonly y: number;
  readonly on: Page;
}

/** Where the page stands, which place it has to come back to, and whether its controls are there: what changes with every scroll event. */
export interface Place {
  readonly top: () => number;
  /** The page has moved. Says whether the controls are there now. */
  readonly moved: (top: number) => boolean;
  /** The page was put somewhere, which is not the reader's own move. */
  readonly put: (top: number) => void;
  /** The position to come back to while the page settles, or null once the reader has moved on their own. */
  readonly kept: () => number | null;
  readonly letGo: () => void;
  /** The page starts to glide by itself, or goes on gliding to another place. */
  readonly glides: (aim: Aim) => void;
  /** Where it is gliding to, or null once it is there or a hand has stopped it. */
  readonly aim: () => Aim | null;
  /** A hand is on the page. Says whether a glide has to be stopped for it. */
  readonly taken: () => boolean;
  /** Whether the card under this paragraph is new, or ends somewhere else than it did. */
  readonly isNewCard: (index: number, end: number) => boolean;
  readonly showControls: (shown: boolean) => void;
}

/** A browser may stop a pixel before the place it was sent to. */
const ARRIVED = 2;

export function createPlace(start: number): Place {
  let top = 0;
  let kept: number | null = start;
  let controls: Controls = controlsAtStart;
  let gliding = false;
  let aim: Aim | null = null;
  let stopped = false;
  let card = '';
  return {
    top: () => top,
    moved(next) {
      // The browser tells of the last part of a glide only after it was stopped, and that is not the reader's own move.
      if (!stopped) controls = controlsAfterScroll(controls, next - top);
      stopped = false;
      top = next;
      if (aim !== null && Math.abs(top - aim.y) < ARRIVED) aim = null;
      return controls.shown;
    },
    put(next) {
      top = next;
    },
    kept: () => kept,
    letGo() {
      kept = null;
    },
    glides(next) {
      gliding = true;
      aim = next;
    },
    aim: () => aim,
    taken() {
      kept = null;
      aim = null;
      const stops = gliding;
      gliding = false;
      // One tap is two events, a pointer and a touch, and the second finds the glide stopped already.
      stopped ||= stops;
      return stops;
    },
    isNewCard(index, end) {
      const before = card;
      card = `${String(index)} ${String(Math.round(end))}`;
      return card !== before;
    },
    showControls(shown) {
      controls = controlsSet(shown);
    },
  };
}
