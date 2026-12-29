import { controlsAfterScroll, controlsAtStart, controlsSet, type Controls } from './controls';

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
  /** The page starts to glide by itself. */
  readonly glides: () => void;
  /** A hand is on the page. Says whether a glide has to be stopped for it. */
  readonly taken: () => boolean;
  /** Whether the card under this paragraph is new, or ends somewhere else than it did. */
  readonly isNewCard: (index: number, end: number) => boolean;
  readonly showControls: (shown: boolean) => void;
}

export function createPlace(start: number): Place {
  let top = 0;
  let kept: number | null = start;
  let controls: Controls = controlsAtStart;
  let gliding = false;
  let stopped = false;
  let card = '';
  return {
    top: () => top,
    moved(next) {
      // The browser tells of the last part of a glide only after it was stopped, and that is not the reader's own move.
      if (!stopped) controls = controlsAfterScroll(controls, next - top);
      stopped = false;
      top = next;
      return controls.shown;
    },
    put(next) {
      top = next;
    },
    kept: () => kept,
    letGo() {
      kept = null;
    },
    glides() {
      gliding = true;
    },
    taken() {
      kept = null;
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
