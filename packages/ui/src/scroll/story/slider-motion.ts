import { shareGoal } from './looks';
import { clamp, towards } from './numbers';

/** How fast the shares change: slowly by themselves, so that it is seen, and at once for a thumb that lets go. */
const WALK = 2.6;
const SNAP = 14;

/** The slider between two shares: it goes from the first to the second by itself, until the reader takes it. */
export interface SliderMotion {
  /** Where it stands, 0 to 1. */
  readonly share: () => number;
  /** Where it is on its way to. `index` is the paragraph whose slider is seen, if there is one. */
  readonly goal: (index: number | undefined, position: number) => number;
  /** Goes on for so many seconds, or with null to its goal at once. */
  readonly follow: (index: number | undefined, position: number, seconds: number | null) => void;
  readonly hold: () => void;
  readonly move: (by: number) => void;
  readonly drop: () => void;
  readonly send: (end: 0 | 1) => void;
}

/** `pulledNow` is called when the reader has done something to it. */
export function createSliderMotion(pulledNow: () => void): SliderMotion {
  let share = 0;
  /** Where the reader has put the slider, until the paragraph is left. `grabbed` is where the thumb took it, while it holds it. */
  let pulled: { readonly to: number; readonly grabbed: number | null } | null = null;

  const goal = (index: number | undefined, position: number): number =>
    index === undefined ? 0 : (pulled?.to ?? shareGoal(position, index));
  const pull = (next: typeof pulled): void => {
    pulled = next;
    pulledNow();
  };

  return {
    share: () => share,
    goal,
    follow(index, position, seconds) {
      const to = goal(index, position);
      if (index === undefined) {
        share = to;
        pulled = null;
        return;
      }
      const atOnce = seconds === null || typeof pulled?.grabbed === 'number';
      share = atOnce ? to : towards(share, to, 1 - Math.exp(-seconds * (pulled === null ? WALK : SNAP)));
    },
    hold() {
      pull({ to: share, grabbed: share });
    },
    move(by) {
      if (typeof pulled?.grabbed === 'number') pull({ to: clamp(pulled.grabbed + by), grabbed: pulled.grabbed });
    },
    drop() {
      if (pulled !== null) pull({ to: Math.round(pulled.to), grabbed: null });
    },
    send(end) {
      pull({ to: end, grabbed: null });
    },
  };
}
