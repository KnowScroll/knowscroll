import type { PictureState } from '@knowscroll/scroll-model';
import { canonicalJson } from '../../model';
import { at, clamp, ease, lerp } from './util';
import type { StateList, Tween } from './types';

/**
 * Where a drawing is between the states of its picture. The prototype read one number, `pos`: the index of a paragraph
 * plus a fraction of the way to the next. The host here also moves between two states that are not neighbours (a control
 * jumps from the beat's state to one of its own), so a position is a `Tween` and `pos` is the special case of two
 * neighbours (`tweenAtPos`).
 */

/** The prototype's `pos` (0 to `count - 1`) as a tween between neighbouring states. */
export function tweenAtPos(pos: number, count: number): Tween {
  const last = Math.max(0, count - 1);
  const from = Math.min(last, Math.max(0, Math.floor(pos + 1e-6)));
  const to = Math.min(last, from + 1);
  return { from, to, t: from === to ? 0 : clamp(pos - from) };
}

/** A whole index of the list, held still. */
export function tweenAtIndex(index: number): Tween {
  return { from: index, to: index, t: 0 };
}

/** The tween part-way along a glide from one index to another (`progress` 0 to 1, already eased by the caller). */
export function tweenBetween(from: number, to: number, progress: number): Tween {
  return { from, to, t: clamp(progress) };
}

/** What each state says: the ids it lights and how many items it reaches (`undefined`: all of them). */
export interface StateInfo {
  readonly lit: ReadonlySet<string>;
  readonly upTo: number | undefined;
}

/** The maths every drawer shares: which state counts now, how far items are reached, how a number blends. */
export interface Timeline {
  readonly info: readonly StateInfo[];
  /** The state the reader is at: the one it is moving to once it has all but arrived. */
  beat(w: Tween): number;
  /** A per-state number blended between the two states while the reader travels (eased). */
  blend(w: Tween, fn: (state: number) => number): number;
  /** How many of `total` items are reached, as a continuous number: 2.4 is two in and a third 40 % in. */
  reachedAt(w: Tween, total: number): number;
}

export function infoOf(states: StateList): readonly StateInfo[] {
  const list: readonly PictureState[] = states.length > 0 ? states : [{}];
  return list.map((s) => ({ lit: new Set(s.lit ?? []), upTo: s.upTo }));
}

export function makeTimeline(states: StateList): Timeline {
  const info = infoOf(states);
  const settled = (w: Tween): boolean => w.from === w.to || w.t >= 1 - 1e-6;
  const beat = (w: Tween): number => (w.t >= 1 - 1e-6 ? w.to : w.from);
  return {
    info,
    beat,
    blend(w, fn) {
      const a = fn(w.from);
      if (settled(w)) return w.t >= 1 - 1e-6 ? fn(w.to) : a;
      const t = ease(clamp(w.t));
      return t > 0 ? lerp(a, fn(w.to), t) : a;
    },
    reachedAt(w, total) {
      const reach = (i: number): number => {
        const s = at(info, i);
        return s.upTo === undefined ? total : Math.min(total, s.upTo);
      };
      if (settled(w)) return reach(beat(w));
      return w.t <= 0 ? reach(w.from) : lerp(reach(w.from), reach(w.to), w.t);
    },
  };
}

const sameState = (a: PictureState, b: PictureState): boolean => canonicalJson(a) === canonicalJson(b);

/**
 * The list to draw and the index in it for the state a figure shows now. A figure's reading model gives its picture's
 * `states` and the `stateIndex` of the beat's own state; a control can then show a state of its own, which the list holds
 * too (it follows its beat's state). The nearest equal state to the beat's index wins; a state the list does not hold
 * (a figure built without a list) is added at the end, so every state has an index.
 */
export function shownStates(
  states: StateList | undefined,
  stateIndex: number | undefined,
  state: PictureState,
): { readonly states: StateList; readonly index: number } {
  const list: StateList = states !== undefined && states.length > 0 ? states : [state];
  const hint = clamp(stateIndex ?? 0, 0, list.length - 1);
  for (let distance = 0; distance < list.length; distance += 1) {
    for (const candidate of distance === 0 ? [hint] : [hint + distance, hint - distance]) {
      const known = list[candidate];
      if (known !== undefined && sameState(known, state)) return { states: list, index: candidate };
    }
  }
  return { states: [...list, state], index: list.length };
}
