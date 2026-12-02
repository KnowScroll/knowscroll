/**
 * One stage's hold on new places (`birth-hold.ts`), between the screen and the camera driver. The stage tells it what the
 * scene holds and how the story stands on each render (`sync`); the driver asks it every frame how big each place is and
 * where a core stands (`frame`), and says where it drew that core (`placeCore`), which the stage's picture of the core
 * reads (`subscribe`, `core`). No React and no three.js: both sides may import it.
 */
import type { FormationPresentationState } from '@knowscroll/client-core';
import {
  coreOf,
  grownIds,
  NO_HELD,
  NO_HOLD,
  scaleOf,
  settle,
  withBodies,
  type BirthPlay,
  type Bodies,
  type HoldState,
} from './birth-hold';

export interface BirthSync {
  /** The places of the map as the person's universe holds them; null while it is still being read. */
  readonly bodies: Bodies | null;
  /** New places may be held: the trial look, the person's own universe, motion welcome. */
  readonly holding: boolean;
  readonly status: FormationPresentationState['status'];
  /** What was decided for the story in hand, if any. */
  readonly mode: 'sky' | 'card' | null;
  readonly play: BirthPlay | null;
}

/** A core on screen, in layout points, with the birth's time (0 while it waits) and the size of its sun there. */
export interface CoreOnScreen {
  readonly x: number;
  readonly y: number;
  /** The radius the star's sun is drawn at, at full size, in layout points. */
  readonly sunPx: number;
  readonly t: number;
  /** The empty universe's first star: its core is the empty sky's own. */
  readonly first: boolean;
}

export interface BirthFrame {
  /** Every place whose drawn size is not simply as built, with its scale (1 included, to restore one let go). */
  readonly grow: readonly (readonly [string, number])[];
  /** The star whose core is drawn, the birth's time, and whether it is the empty universe's first; null for none. */
  readonly core: { readonly systemId: string; readonly t: number; readonly first: boolean } | null;
}

export interface BirthHolder {
  readonly sync: (input: BirthSync) => void;
  readonly frame: (now: number) => BirthFrame;
  readonly placeCore: (core: CoreOnScreen | null) => void;
  readonly core: () => CoreOnScreen | null;
  readonly subscribe: (listener: () => void) => () => void;
  /** A place is held now, out of sight: the stage can play its birth. */
  readonly holds: (id: string) => boolean;
  /** The driver could not hide these held places this frame: the scene draws them only as far-field points. */
  readonly placeFar: (ids: ReadonlySet<string>) => void;
  /** The places held back now, out of sight: what is not yet to be counted or reached. The same set until it changes. */
  readonly held: () => ReadonlySet<string>;
  /** Told the held places whenever they change (a place is held, let go or played), and with none when the stage goes. */
  readonly subscribeHeld: (listener: (held: ReadonlySet<string>) => void) => () => void;
  /**
   * How much of `id` is drawn as of the last frame, 0 to 1: 0 while it is held, 1 for a place no birth touches. What a
   * place does to the sky's bend is weighed by it, so a place the person cannot see yet bends nothing.
   */
  readonly shown: (id: string) => number;
  /**
   * A place drawn too small (or not at all) at the last frame to be named, tapped or reached by the ship. The scene's
   * anchors report only their own object's visibility, not a hidden system's round its sun.
   */
  readonly unnamed: (id: string) => boolean;
}

/** A growing place is named, tapped and reached once it is drawn this big. */
const NAMED_FROM = 0.6;

export function createBirthHolder(): BirthHolder {
  let state: HoldState = NO_HOLD;
  let last: BirthSync | null = null;
  let idsKey = '';
  let stars: ReadonlySet<string> = new Set();
  /** Held places the scene could not hide (a star drawn only as a point of the far field): their story is the card. */
  let far: ReadonlySet<string> = new Set();
  let core: CoreOnScreen | null = null;
  /** Ids the driver was last told to scale, so one that leaves the list is put back to 1 once. */
  let scaled = new Set<string>();
  /** The scales handed to the driver at the last frame. */
  let lastScales = new Map<string, number>();
  /** The star held over the empty universe: its core is drawn as the empty sky's, the size the person just saw. */
  let firstStar: string | null = null;
  const listeners = new Set<() => void>();
  const heldListeners = new Set<(held: ReadonlySet<string>) => void>();
  let heldNow: ReadonlySet<string> = NO_HELD;
  /** Tells the readers of the held places, when the set of them is not what they were last told. */
  const announceHeld = () => {
    if (state.held.size === heldNow.size && [...state.held.keys()].every((id) => heldNow.has(id))) return;
    heldNow = state.held.size === 0 ? NO_HELD : new Set(state.held.keys());
    for (const listener of [...heldListeners]) listener(heldNow);
  };
  const step = (now: number) => {
    if (last === null) return;
    state = settle(state, { status: last.status, mode: last.mode }, last.play, now);
  };
  return {
    sync(input) {
      const now = performance.now();
      const bodies = input.bodies;
      if (bodies !== null) {
        const key = `${bodies.stars.join(',')}|${bodies.planets.map((planet) => planet.id).join(',')}|${[...bodies.loaded].join(',')}`;
        if (key !== idsKey || state.drawn === null) {
          idsKey = key;
          stars = new Set(bodies.stars);
          state = withBodies(state, bodies, now, input.holding);
        }
      }
      last = input;
      step(now);
      announceHeld();
    },
    frame(now) {
      step(now);
      announceHeld();
      const play = last?.play ?? null;
      const ids = new Set(grownIds(state, play));
      const grow: (readonly [string, number])[] = [];
      for (const id of ids) grow.push([id, scaleOf(state, play, id, now)]);
      for (const id of scaled) if (!ids.has(id)) grow.push([id, 1]);
      scaled = ids;
      lastScales = new Map(grow);
      const at = coreOf(state, play, stars, now);
      if (at !== null && state.fromEmpty) firstStar = at.systemId;
      return { grow, core: at === null ? null : { ...at, first: at.systemId === firstStar } };
    },
    placeCore(next) {
      if (next === core) return;
      if (
        next !== null &&
        core !== null &&
        next.t === core.t &&
        Math.abs(next.x - core.x) < 0.5 &&
        Math.abs(next.y - core.y) < 0.5 &&
        Math.abs(next.sunPx - core.sunPx) < 0.5
      )
        return;
      core = next;
      for (const listener of [...listeners]) listener();
    },
    core: () => core,
    subscribe(listener) {
      listeners.add(listener);
      return () => listeners.delete(listener);
    },
    held: () => heldNow,
    subscribeHeld(listener) {
      heldListeners.add(listener);
      listener(heldNow);
      return () => void heldListeners.delete(listener);
    },
    shown: (id) => (state.held.has(id) ? 0 : (lastScales.get(id) ?? 1)),
    holds: (id) => state.held.has(id) && !far.has(id),
    placeFar(ids) {
      far = ids;
    },
    unnamed: (id) => state.held.has(id) || (lastScales.get(id) ?? 1) < NAMED_FROM,
  };
}
