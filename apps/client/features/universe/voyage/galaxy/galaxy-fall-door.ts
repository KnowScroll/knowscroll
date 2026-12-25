import { createContext, useSyncExternalStore } from 'react';
import type { VoyageTarget } from '../ladder';
import type { GalaxyWords } from './galaxy-words';

/** What the surface needs to know of the fall while it runs: that it does, and what the header says meanwhile. */
export interface FallDoorState {
  /** The stage's layer answers: its code has come and it is mounted. The card offers "Fall in" only then. */
  readonly ready: boolean;
  /** A fall is on (from "Fall in" to the moment the camera is let go): the card, the chips and the rail are put away. */
  readonly running: boolean;
  /** The header's words inside the black hole; null where the header says what it always does. */
  readonly words: GalaxyWords | null;
}

/** What the stage's fall layer answers to. */
export interface FallAnswers {
  /** "Fall in" was pressed: begin as soon as the camera rests at the heart. */
  readonly begin: () => void;
  /** Back or Escape: true when the fall took it (there is one, and it was not past turning back). */
  readonly back: () => boolean;
}

/**
 * The door between the black hole's card (the surface's) and the fall (the stage's layer, `galaxy-fall-stage.tsx`), which
 * share nothing else: the card begins it, Back and Escape ask it first (`back-with-outer.ts`), and the surface reads whether
 * it runs and what the header says. One per Universe screen, made where the moment's own stop is, and given only to the
 * person's own Universe in the new look (never to a friend's, never to the old look) and only on the web, where the fall
 * can be drawn. Nothing here decides anything of the fall's: that is `fall-run.ts`'s.
 */
export interface GalaxyFallDoor {
  /** The card's "Fall in". Does nothing where no layer answers (the stage is not at a galaxy's heart). */
  readonly begin: () => void;
  /** Back and Escape: puts the fall one step back or ahead if one runs, and says whether it did. */
  readonly close: () => boolean;
  readonly getState: () => FallDoorState;
  readonly subscribe: (listener: () => void) => () => void;
  /** The stage's layer says how it answers, and takes it back (null) as it goes. */
  readonly answer: (answers: FallAnswers | null) => void;
  /** The stage's layer says whether a fall runs and what the header says; a listener hears only a change. */
  readonly tell: (state: Pick<FallDoorState, 'running' | 'words'>) => void;
}

/** A door nobody answers at, for a screen that has none: the surface reads it in the same way. */
export const NO_FALL: FallDoorState = { ready: false, running: false, words: null };

const sameWords = (a: GalaxyWords | null, b: GalaxyWords | null): boolean =>
  a === b || (a !== null && b !== null && a.title === b.title && a.line === b.line && a.back === b.back);

export function createFallDoor(): GalaxyFallDoor {
  let answers: FallAnswers | null = null;
  let state = NO_FALL;
  const listeners = new Set<() => void>();
  const become = (next: FallDoorState): void => {
    state = next;
    for (const listener of listeners) listener();
  };
  return {
    begin: () => answers?.begin(),
    close: () => answers?.back() === true,
    getState: () => state,
    subscribe: (listener) => {
      listeners.add(listener);
      return () => void listeners.delete(listener);
    },
    answer: (next) => {
      answers = next;
      // Nobody answers any more (the stage went): nothing runs.
      if (next === null) {
        if (state !== NO_FALL) become(NO_FALL);
      } else if (!state.ready) become({ ...state, ready: true });
    },
    tell: (next) => {
      if (next.running === state.running && sameWords(next.words, state.words)) return;
      become({ ready: state.ready, running: next.running, words: next.words });
    },
  };
}

/** The door of the screen the stage is on; null where there is none (a friend's Universe, the old look, a phone's own app, the gallery). */
export const GalaxyFallDoorContext = createContext<GalaxyFallDoor | null>(null);

/** A door nobody uses, read where a screen has no door (the hook is called either way). */
const INERT = createFallDoor();

/** Whether a fall runs and what the header says, read from `door` (null: from a door that never changes). */
export function useFallDoorState(door: GalaxyFallDoor | null): FallDoorState {
  const used = door ?? INERT;
  return useSyncExternalStore(used.subscribe, used.getState);
}

/**
 * The one rule for where the fall may be played (#983): the galaxy (its system id) whose heart the camera is at, or null. Only in
 * the person's own Universe in the new look (`own`), only where a door is given (the web: a friend's Universe, the old look and a
 * phone's own app have none), only at the black hole of a galaxy the stage draws (`drawn`), never at its stop or a star.
 */
export function galaxyAtHeart(input: {
  readonly own: boolean;
  readonly door: GalaxyFallDoor | null;
  readonly target: Pick<VoyageTarget, 'stop' | 'systemId' | 'heart'>;
  readonly drawn: readonly { readonly systemId: string }[];
}): string | null {
  const { own, door, target, drawn } = input;
  if (!own || door === null || target.stop !== 'galaxy' || target.heart !== true || target.systemId === null)
    return null;
  return drawn.some((world) => world.systemId === target.systemId) ? target.systemId : null;
}

/**
 * Whether the black hole is a button the person can press (#983): at the galaxy's stop, drawn, not in a flight, and neither a fall
 * runs nor the moment a star becomes a galaxy is up. A press opens the card, and its "Fall in" would have nothing to begin while the
 * moment is up (the two never run at once), so while its last sentence is on the screen the hole is not offered.
 */
export function heartPressable(input: {
  readonly atGalaxyStop: boolean;
  readonly drawn: boolean;
  readonly flying: boolean;
  readonly fallRunning: boolean;
  readonly momentUp: boolean;
}): boolean {
  return input.atGalaxyStop && input.drawn && !input.flying && !input.fallRunning && !input.momentUp;
}
