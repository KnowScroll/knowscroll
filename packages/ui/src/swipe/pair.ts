import type { Drawing, Picture, SwipeSettings } from './driver.types';
import { besideTo, minus, type Neighbour } from './neighbour';
import { NOWHERE, SLOP, outOf, type Offset, type Size } from './swipe';
import type { Way } from './ways';

/** How long a picture takes to leave, to come in and to go back to its place. */
const LEAVE_MS = 180;
const ARRIVE_MS = 260;
const SETTLE_MS = 240;
/** How far a key moves the picture at a soft edge. */
const NUDGE = 28;
/** How far a picture with parts leans to the side, the first time a person meets one. */
const LEAN = 32;

/** A neighbour that is drawn, and where the picture is once that one has its place. */
export interface Placed extends Neighbour {
  readonly way: Way;
  readonly to: Offset;
}

/** The picture and the one beside it: how they move together. It decides nothing about where a swipe leads. */
export interface Pair {
  readonly place: (picture: Picture) => void;
  readonly size: () => Size;
  readonly at: () => Offset;
  /** The picture is still on its way to its place, or leans. */
  readonly isAway: () => boolean;
  readonly beside: () => Placed | undefined;
  /** Draws the neighbour on that side and no other; without a way there is none. */
  readonly showBeside: (way: Way | undefined) => void;
  readonly put: (offset: Offset) => void;
  readonly settle: () => void;
  readonly lean: () => void;
  /** Gives way a little and comes back: there is nothing on that side. */
  readonly nudge: (way: Way) => void;
  /** Out of sight, and the neighbour into its place. From where it is, or from `from`. */
  readonly goOut: (way: Way, done: () => void, from?: Offset) => void;
  /** Another picture is in the frame from now on. */
  readonly rename: (itemKey: string) => void;
  /** The new picture slides in from there. Without a side to come from it stands in its place at once. */
  readonly comeIn: (from: Offset | undefined) => void;
  /** The neighbour is the picture now. Says where that one is drawn. */
  readonly takeOver: (neighbour: Placed) => Offset;
  /** After `takeOver`: it goes on from there to its place. */
  readonly settleFrom: (from: Offset) => void;
}

/** Before the frame is laid out nothing moves. */
const unplaced: Picture = {
  size: () => ({ width: 0, height: 0 }),
  at: () => NOWHERE,
  put: () => undefined,
  slide: (_to, _ms, { done } = {}) => done?.(),
};

export function createPair(settings: () => SwipeSettings, show: Drawing['show']): Pair {
  let picture = unplaced;
  let item = '';
  let beside: Placed | undefined;

  const showBeside = (way: Way | undefined) => {
    if (way === beside?.way) return;
    const next = way === undefined || settings().still ? undefined : settings().beside[way];
    if (way === undefined || next === undefined) {
      if (beside !== undefined) show(undefined);
      beside = undefined;
      return;
    }
    beside = { ...next, way, to: besideTo(way, picture.size(), next) };
    show({ way, of: item });
  };
  const settle = () => {
    if (!settings().still) picture.slide(NOWHERE, SETTLE_MS, { done: () => showBeside(undefined) });
  };

  return {
    place: (next) => {
      picture = next;
    },
    size: () => picture.size(),
    at: () => picture.at(),
    isAway: () => {
      const { x, y } = picture.at();
      return Math.hypot(x, y) > SLOP;
    },
    beside: () => beside,
    showBeside,
    put: (offset) => picture.put(offset),
    settle,
    lean: () => {
      showBeside('left');
      picture.slide({ x: -LEAN, y: 0 }, SETTLE_MS);
    },
    nudge: (way) => {
      if (settings().still) return;
      const { x, y } = outOf(way, { width: NUDGE, height: NUDGE });
      picture.slide({ x, y }, SETTLE_MS / 3, { done: settle });
    },
    goOut: (way, done, from) => {
      showBeside(way);
      const options = { done, ...(from === undefined ? {} : { from }) };
      if (beside === undefined) picture.slide(outOf(way, picture.size()), LEAVE_MS, options);
      else picture.slide(beside.to, ARRIVE_MS, options);
    },
    rename: (itemKey) => {
      item = itemKey;
    },
    comeIn: (from) => {
      if (from === undefined) picture.slide(NOWHERE, 0);
      else picture.slide(NOWHERE, ARRIVE_MS, { from });
    },
    takeOver: ({ to }) => {
      beside = undefined;
      return minus(picture.at(), to);
    },
    settleFrom: (from) => {
      show(undefined);
      picture.slide(NOWHERE, SETTLE_MS, { from });
    },
  };
}
