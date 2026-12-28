import { story } from '@knowscroll/design-tokens';

/** Whether the controls are on the screen, and how far the thumb has gone one way since it last turned. */
export interface Controls {
  readonly shown: boolean;
  /** Reading on counts up, going back counts down. */
  readonly run: number;
}

export const controlsAtStart: Controls = { shown: true, run: 0 };

/** The page has moved. Reading on hides the controls at once, going back a little brings them. */
export function controlsAfterScroll({ shown, run }: Controls, moved: number): Controls {
  if (moved === 0) return { shown, run };
  const same = Math.sign(run) === Math.sign(moved);
  const next = (same ? run : 0) + moved;
  if (next > story.controls.hideAfter) return { shown: false, run: next };
  if (next < -story.controls.showAfter) return { shown: true, run: next };
  return { shown, run: next };
}

/** A tap on the page, or a control that takes the focus. */
export const controlsSet = (shown: boolean): Controls => ({ shown, run: 0 });
