/**
 * Where the formation story is told in the trial look: as a birth in the sky, or as today's card. One store per signed-in
 * Universe screen (`universe-screen.tsx` provides it by {@link SkyBirthContext}, only in the trial look with motion
 * welcome and 3D drawn), read by `formation-presentation.tsx`, which keeps the whole protocol, and by the voyage stage,
 * which holds the new place and draws the birth.
 *
 * The choice is made once per story, before it is mounted, and never changed: unmounting a story once it has started
 * acknowledges it as skipped, and a story is told once per account. Without a stage that can play it, it is the card. One
 * thing may put the choice off for a moment: the stage may say "wait" (a new star the account's groups read does not hold yet
 * cannot be placed, and its read is on the way); the story is then not mounted, and nothing is decided, until the stage says
 * yes or no.
 */
import { createContext } from 'react';
import type { FormationPresentationFact } from '@knowscroll/contracts';
import type { FormationPresentationState } from '@knowscroll/client-core';
import { NO_HELD, type BirthPlay } from './birth-hold';

/** The session's formation story, as far as the stage needs to follow it. */
export interface FormationSource {
  readonly getState: () => FormationPresentationState;
  readonly subscribe: (listener: () => void) => () => void;
}

export type BirthMode = 'sky' | 'card';

/** What the stage answers: it holds the story's new place and the camera is where the birth can be seen; or `'wait'`. */
export interface SkyBirthStage {
  readonly canPlay: (fact: FormationPresentationFact) => boolean | 'wait';
}

export interface SkyBirthState {
  /** The birth under way, from its mounting until it ends or is skipped. */
  readonly play: BirthPlay | null;
  /** Grows with each choice made, so a reader that keeps the choices learns of a new one. */
  readonly decided: number;
  /** The story as the session holds it. */
  readonly formation: FormationPresentationState;
  /**
   * The places the stage holds back for a birth: out of sight, so not yet counted in the header's lines. The same set
   * until it changes.
   */
  readonly held: ReadonlySet<string>;
}

export interface SkyBirthStore {
  readonly setStage: (stage: SkyBirthStage | null) => void;
  /** The sky or the card for this story: decided the first time it is asked, unless the stage says to wait (`'pending'`). */
  readonly modeFor: (fact: FormationPresentationFact) => BirthMode | 'pending';
  /** The stage's answer may have changed (a read came, a wait ran out): readers ask again. */
  readonly reconsider: () => void;
  /** What was decided for this story, if anything yet. */
  readonly modeOf: (transitionId: string) => BirthMode | null;
  /** The stage tells which places it holds back, and with none when it goes. */
  readonly setHeld: (held: ReadonlySet<string>) => void;
  readonly play: (play: BirthPlay) => void;
  /** The birth of this story is over (shown, skipped or unmounted). */
  readonly end: (transitionId: string) => void;
  readonly getState: () => SkyBirthState;
  readonly subscribe: (listener: () => void) => () => void;
}

export function createSkyBirth(formation: FormationSource): SkyBirthStore {
  let stage: SkyBirthStage | null = null;
  const modes = new Map<string, BirthMode>();
  let state: SkyBirthState = { play: null, decided: 0, formation: formation.getState(), held: NO_HELD };
  const listeners = new Set<() => void>();
  const publish = (next: SkyBirthState) => {
    state = next;
    for (const listener of [...listeners]) listener();
  };
  let unfollow: (() => void) | null = null;
  const follow = () => {
    if (unfollow !== null) return;
    unfollow = formation.subscribe(() => {
      const now = formation.getState();
      if (now !== state.formation) publish({ ...state, formation: now });
    });
  };
  return {
    setStage(next) {
      stage = next;
    },
    modeFor(fact) {
      const known = modes.get(fact.transitionId);
      if (known !== undefined) return known;
      const answer = stage?.canPlay(fact);
      if (answer === 'wait') return 'pending';
      const mode: BirthMode = answer === true ? 'sky' : 'card';
      modes.set(fact.transitionId, mode);
      // Told after the answer is returned: the caller may be rendering.
      queueMicrotask(() => publish({ ...state, decided: state.decided + 1 }));
      return mode;
    },
    reconsider: () => publish({ ...state, decided: state.decided + 1 }),
    modeOf: (transitionId) => modes.get(transitionId) ?? null,
    setHeld(held) {
      if (held !== state.held) publish({ ...state, held });
    },
    play(play) {
      if (state.play?.transitionId === play.transitionId) return;
      publish({ ...state, play });
    },
    end(transitionId) {
      if (state.play?.transitionId !== transitionId) return;
      publish({ ...state, play: null });
    },
    getState: () => {
      // Read afresh while nobody listens, so a first render never sees a stale story.
      if (unfollow === null && formation.getState() !== state.formation)
        state = { ...state, formation: formation.getState() };
      return state;
    },
    subscribe(listener) {
      follow();
      listeners.add(listener);
      return () => {
        listeners.delete(listener);
        if (listeners.size === 0 && unfollow !== null) {
          unfollow();
          unfollow = null;
        }
      };
    },
  };
}

/** The screen's store; null where every story is the card (the switch off, Simple drawing, reduced motion, a friend's). */
export const SkyBirthContext = createContext<SkyBirthStore | null>(null);
