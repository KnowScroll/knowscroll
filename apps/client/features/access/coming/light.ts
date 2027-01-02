import { MAX_STEP_SECONDS } from '../../universe/space/frame-clock';
import type { Moment } from './scenes';

const COMES_IN_SECONDS = 1.5;
/** How much of the way to the finger, or back, the light goes in a sixtieth of a second. */
const FOLLOWS = 0.16;
const RETURNS = 0.05;
/** The moment a still picture shows. */
const STILL_SECONDS = 1.2;

/** What moves in a drawing: its time, the finger that pulls the light, and the light coming in. */
export interface Light {
  /** The finger holds the light at -1 to 1. */
  readonly hold: (pull: number) => void;
  readonly letGo: () => void;
  /** The feature was switched on: the light comes in, and `then` runs once when it is there. */
  readonly comeIn: (then: () => void) => void;
  /** It was switched off again: the light goes back to where it was. */
  readonly goBack: () => void;
  /** Goes on by this many seconds. */
  readonly step: (seconds: number) => Pick<Moment, 'time' | 'open' | 'pull'>;
}

export function createLight(): Light {
  let time = STILL_SECONDS;
  let open = 0;
  let pull = 0;
  let held: number | undefined;
  let arrived: (() => void) | undefined;
  return {
    hold(to) {
      held = Math.min(1, Math.max(-1, to));
    },
    letGo() {
      held = undefined;
    },
    comeIn(then) {
      arrived = then;
    },
    goBack() {
      arrived = undefined;
      open = 0;
    },
    step(seconds) {
      const passed = Math.min(MAX_STEP_SECONDS, seconds);
      time += passed;
      pull += ((held ?? 0) - pull) * (1 - (1 - (held === undefined ? RETURNS : FOLLOWS)) ** (passed * 60));
      if (arrived !== undefined) {
        open = Math.min(1, open + passed / COMES_IN_SECONDS);
        if (open === 1) {
          const then = arrived;
          arrived = undefined;
          then();
        }
      }
      return { time, open, pull };
    },
  };
}
