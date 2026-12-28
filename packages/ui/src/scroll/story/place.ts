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
  /** Whether it has glided since this was last asked. */
  readonly glided: () => boolean;
  readonly showControls: (shown: boolean) => void;
}

export function createPlace(start: number): Place {
  let top = 0;
  let kept: number | null = start;
  let controls: Controls = controlsAtStart;
  let gliding = false;
  return {
    top: () => top,
    moved(next) {
      controls = controlsAfterScroll(controls, next - top);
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
    glided() {
      const was = gliding;
      gliding = false;
      return was;
    },
    showControls(shown) {
      controls = controlsSet(shown);
    },
  };
}
