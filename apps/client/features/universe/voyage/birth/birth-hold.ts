/**
 * Which new places the trial look holds back for a birth in the sky, and how big each is drawn. Pure: the stage's
 * controller keeps the state, and the driver asks for every scale on every frame.
 *
 * The formation story arrives a moment after the map that already holds its new star: the scene is read, then the story
 * is read and claimed. So a star or planet this stage sees for the first time, after it has drawn the scene once
 * without it, is held: not drawn at all, until the story says what it is. A birth in the sky then grows it in; anything
 * else (no story, the card, a story for something else, a read that fails) lets it grow in at once, and nothing is held
 * longer than {@link HOLD_CAP_MS}. The first scene a stage draws holds nothing: it cannot tell new from old.
 */
import type { FormationPresentationFact } from '@knowscroll/contracts';
import type { FormationPresentationState } from '@knowscroll/client-core';
import { planetAloneScale, planetScale, sunScale } from './birth-curve';

/** What a story in the sky plays: a new star with its first planet, or a planet alone in a star already drawn. */
export type BirthKind = 'star' | 'planet';

/** A birth under way in the sky: started when the formation story was mounted. */
export interface BirthPlay {
  readonly transitionId: string;
  readonly kind: BirthKind;
  readonly systemId: string;
  readonly planetId: string;
  /** `performance.now()` when it started, in ms. */
  readonly startedAt: number;
}

export interface HoldState {
  /** The ids of every star and planet in the scene last drawn; null before the first. */
  readonly drawn: ReadonlySet<string> | null;
  /** How many stars that scene had. */
  readonly drawnStars: number;
  /** The places held back, each with when it was first held (ms). */
  readonly held: ReadonlyMap<string, number>;
  /** The places let go, each with when (ms): they grow in over {@link RELEASE_GROW_MS}. */
  readonly growing: ReadonlyMap<string, number>;
  /** The places a birth is playing, or played: never held again, and drawn whole once it is over. */
  readonly played: ReadonlySet<string>;
  /** The hold began over a scene with no star: the empty universe's core stands where its first star is held. */
  readonly fromEmpty: boolean;
}

export const NO_HOLD: HoldState = {
  drawn: null,
  drawnStars: 0,
  held: new Map(),
  growing: new Map(),
  played: new Set(),
  fromEmpty: false,
};

/** Nothing is held longer than this: a story whose read or claim takes longer is shown as the card. */
export const HOLD_CAP_MS = 4000;
/** A new place seen while the story's read has not started yet is held this long for it to start. */
export const IDLE_GRACE_MS = 600;
/** A place let go without a birth grows in over this long. */
export const RELEASE_GROW_MS = 800;

/** The story's states in which it may still turn out to be the birth of what is held. */
const PENDING: ReadonlySet<FormationPresentationState['status']> = new Set(['reading', 'claiming', 'waiting', 'ready']);

/** What the story plays in the sky, if it is one the sky can play: never a still, which has no planet. */
export function birthOf(fact: FormationPresentationFact): {
  readonly kind: BirthKind;
  readonly systemId: string | null;
  readonly planetId: string;
} | null {
  const sequence = fact.sequence;
  if (sequence.kind !== 'planet') return null;
  if (sequence.newSystem) return { kind: 'star', systemId: sequence.newSystem.systemId, planetId: sequence.planetId };
  return { kind: 'planet', systemId: null, planetId: sequence.planetId };
}

/**
 * The scene now draws `ids` (every star and planet), `stars` of them stars. Places not in the scene drawn before are
 * held when `holding` (the trial look, own universe, motion welcome); places that left the scene are forgotten.
 */
export function withBodies(
  state: HoldState,
  bodies: { readonly ids: readonly string[]; readonly stars: number },
  now: number,
  holding: boolean,
): HoldState {
  const ids = new Set(bodies.ids);
  const held = new Map([...state.held].filter(([id]) => ids.has(id)));
  const growing = new Map([...state.growing].filter(([id]) => ids.has(id)));
  let fromEmpty = held.size > 0 && state.fromEmpty;
  if (state.drawn !== null && holding)
    for (const id of ids)
      if (!state.drawn.has(id) && !state.played.has(id) && !held.has(id)) {
        if (held.size === 0) fromEmpty = state.drawnStars === 0;
        held.set(id, now);
      }
  return { drawn: ids, drawnStars: bodies.stars, held, growing, played: state.played, fromEmpty };
}

/**
 * Lets go of what no story will play. `mode` is what was decided for the story's fact (the sky, the card, or not yet);
 * `play` the birth under way.
 */
export function settle(
  state: HoldState,
  formation: { readonly status: FormationPresentationState['status']; readonly mode: 'sky' | 'card' | null },
  play: BirthPlay | null,
  now: number,
): HoldState {
  let changed = false;
  const held = new Map(state.held);
  const growing = new Map(state.growing);
  const played = new Set(state.played);
  if (play !== null)
    for (const id of [play.systemId, play.planetId])
      if (!played.has(id)) {
        played.add(id);
        changed = true;
      }
  for (const [id, since] of state.held) {
    if (played.has(id)) {
      held.delete(id);
      changed = true;
      continue;
    }
    const waited = now - since;
    const pending =
      formation.mode !== 'card' &&
      waited < HOLD_CAP_MS &&
      (PENDING.has(formation.status) || (formation.status === 'idle' && waited < IDLE_GRACE_MS));
    if (pending) continue;
    held.delete(id);
    growing.set(id, now);
    changed = true;
  }
  for (const [id, at] of state.growing)
    if (now - at >= RELEASE_GROW_MS) {
      growing.delete(id);
      changed = true;
    }
  if (!changed) return state;
  return { ...state, held, growing, played, fromEmpty: held.size > 0 && state.fromEmpty };
}

const easeOut = (x: number): number => 1 - Math.pow(1 - Math.min(1, Math.max(0, x)), 3);

/** How big `id` is drawn now: 1 as built, 0 not at all. */
export function scaleOf(state: HoldState, play: BirthPlay | null, id: string, now: number): number {
  if (play !== null && (id === play.systemId || id === play.planetId)) {
    const t = Math.max(0, now - play.startedAt) / 1000;
    if (play.kind === 'planet') return id === play.planetId ? planetAloneScale(t) : 1;
    return id === play.systemId ? sunScale(t) : planetScale(t);
  }
  if (state.held.has(id)) return 0;
  const released = state.growing.get(id);
  return released === undefined ? 1 : easeOut((now - released) / RELEASE_GROW_MS);
}

/** Every place whose scale is not simply 1 now. */
export function grownIds(state: HoldState, play: BirthPlay | null): readonly string[] {
  return [...state.held.keys(), ...state.growing.keys(), ...(play === null ? [] : [play.systemId, play.planetId])];
}

/**
 * Where the core is drawn, if anywhere: the star a birth is opening, or, while the empty universe's first star is held,
 * that star (its core waits where it will open). `t` is the birth's own time, 0 while it waits.
 */
export function coreOf(
  state: HoldState,
  play: BirthPlay | null,
  stars: ReadonlySet<string>,
  now: number,
): { readonly systemId: string; readonly t: number } | null {
  if (play !== null) return play.kind === 'star' ? { systemId: play.systemId, t: (now - play.startedAt) / 1000 } : null;
  if (!state.fromEmpty) return null;
  for (const id of state.held.keys()) if (stars.has(id)) return { systemId: id, t: 0 };
  return null;
}
