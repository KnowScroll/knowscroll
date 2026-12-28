import {
  NOWHERE,
  OVER,
  beginSwipe,
  endSwipe,
  followingOf,
  holdsPage,
  moveSwipe,
  outOf,
  type Caught,
  type Finger,
  type Offset,
  type Size,
  type Swipe,
  type SwipeStart,
} from './swipe';
import type { Move, Way, Ways } from './ways';

/** How long a picture takes to leave, to come in and to go back to its place. */
const LEAVE_MS = 180;
const ARRIVE_MS = 260;
const SETTLE_MS = 240;
/** The next one may still be on its way from the server. After this long the picture comes back, with the notice that says so. */
const WAIT_MS = 600;
/** How long the word of a soft edge stays to be read. */
const WORD_MS = 900;
/** How far a key moves the picture at a soft edge. */
const NUDGE = 28;
/** The next one comes in from its side only if it is there this soon after the last one left. */
const FOLLOWS_MS = 3000;

/** What moves: the platform's own way to put it somewhere and to slide it. */
export interface Picture {
  readonly size: () => Size;
  /** Where it is drawn now, also in the middle of a slide. */
  readonly at: () => Offset;
  readonly put: (offset: Offset) => void;
  /** Slides it from `from`, or from where it is. A new slide replaces the one before it, and `done` of that one is not called. */
  readonly slide: (to: Offset, ms: number, options?: { readonly from?: Offset; readonly done?: () => void }) => void;
}

/** A word beside the picture, on the side it moves away from. `clear` goes from 0 to 1. */
export interface Told {
  readonly way: Way;
  readonly word: string;
  readonly isEdge: boolean;
  readonly clear: number;
}

export interface SwipeSettings {
  readonly ways: Ways;
  readonly enabled: boolean;
  /** Reduced motion: nothing slides, and everything still works. */
  readonly still: boolean;
  /** The next one takes the place of this one inside the same frame, so it must wait until this one is out of sight. */
  readonly swapsInPlace: boolean;
  readonly onMove: (move: Move) => void;
  /** How far a pull has got, from 0 to 1, for a meter; `undefined` when there is none. */
  readonly onFollow: ((way: Way | undefined, share: number) => void) | undefined;
}

export interface SwipeDriver {
  /** What it moves, once that is there. */
  readonly place: (picture: Picture) => void;
  /** The newest settings; it follows no finger before it has them. */
  readonly update: (settings: SwipeSettings) => void;
  readonly begin: (start: SwipeStart) => void;
  readonly move: (finger: Finger) => void;
  readonly release: (finger: Finger) => void;
  /** Forgets the finger: a second one came, the browser took it, or a sheet opened. */
  readonly drop: () => void;
  readonly isFollowing: () => boolean;
  readonly holdsPage: () => boolean;
  /** The same move without a finger: a key, or an action of a screen reader. */
  readonly go: (way: Way) => void;
  /** What is in the frame is new. */
  readonly arrive: () => void;
  readonly stop: () => void;
}

/** The way the last picture left. Each Reel and each Scroll has a frame of its own, so the next frame reads it here. */
let lastLeft: { readonly way: Way; readonly until: number } | undefined;

const OPPOSITE: Readonly<Record<Way, Way>> = { up: 'down', down: 'up', left: 'right', right: 'left' };

/** Before the frame is laid out nothing moves. */
const unplaced: Picture = {
  size: () => ({ width: 0, height: 0 }),
  at: () => NOWHERE,
  put: () => undefined,
  slide: (_to, _ms, { done } = {}) => done?.(),
};

/** Joins the rules of a swipe to the picture that moves. The same on every platform. */
export function createSwipeDriver(first: SwipeSettings, tell: (told: Told | undefined) => void): SwipeDriver {
  let picture = unplaced;
  let settings = first;
  let swipe: Swipe = OVER;
  let caught: Caught | undefined;
  /** Asks for the next one now. Set while the picture leaves and the next one has not been asked for. */
  let ask: (() => void) | undefined;
  let later: ReturnType<typeof setTimeout> | undefined;

  const after = (ms: number, act: (() => void) | undefined) => {
    clearTimeout(later);
    later = act === undefined ? undefined : setTimeout(act, ms);
  };
  const settle = () => {
    if (!settings.still) picture.slide(NOWHERE, SETTLE_MS);
  };
  const quiet = () => {
    tell(undefined);
    settings.onFollow?.(undefined, 0);
  };
  const comeBack = () => {
    lastLeft = undefined;
    quiet();
    settle();
  };

  const leave = (way: Way, move: Move) => {
    const { still, swapsInPlace, onMove } = settings;
    const { width, height } = picture.size();
    if (still || width === 0 || height === 0) {
      quiet();
      onMove(move);
      return;
    }
    lastLeft = { way, until: Date.now() + FOLLOWS_MS };
    const request = () => {
      ask = undefined;
      after(WAIT_MS, comeBack);
      onMove(move);
    };
    if (swapsInPlace) ask = request;
    else request();
    picture.slide(outOf(way, { width, height }), LEAVE_MS, { done: () => ask?.() });
  };

  const showEdge = (way: Way, word: string) => {
    tell({ way, word, isEdge: true, clear: 1 });
    settings.onFollow?.(undefined, 0);
    after(WORD_MS, () => tell(undefined));
  };

  const draw = () => {
    const { ways, still, onFollow } = settings;
    const following = followingOf(swipe, ways, caught);
    if (following === undefined) return;
    const { way, lead, offset, share } = following;
    if (!still) picture.put(offset);
    const away = Math.max(Math.abs(offset.x), Math.abs(offset.y));
    const clear = still ? Math.min(1, share * 2) : Math.min(1, Math.max(0, (away - 34) / 26));
    tell({ way, word: lead.word, isEdge: lead.move === undefined, clear });
    onFollow?.(way, share);
  };

  return {
    place: (next) => {
      picture = next;
    },
    update: (next) => {
      settings = next;
    },
    begin: (start) => {
      // A quick finger does not wait for the slide of the last one.
      ask?.();
      swipe = settings.enabled ? beginSwipe(start) : OVER;
    },
    move: (finger) => {
      const before = swipe.step;
      swipe = moveSwipe(swipe, finger);
      if (swipe.step !== 'following') return;
      if (before !== 'following') {
        after(0, undefined);
        caught = { offset: picture.at(), at: finger.at };
      }
      draw();
    },
    release: (finger) => {
      const release = settings.enabled ? endSwipe(swipe, finger, settings.ways) : ({ kind: 'stay' } as const);
      const followed = swipe.step === 'following';
      swipe = OVER;
      if (!followed) return;
      switch (release.kind) {
        case 'go':
          leave(release.way, release.move);
          return;
        case 'edge':
          settle();
          showEdge(release.way, release.word);
          return;
        case 'stay':
        case 'nothing':
          comeBack();
      }
    },
    drop: () => {
      const followed = swipe.step === 'following';
      swipe = OVER;
      if (followed) comeBack();
    },
    isFollowing: () => swipe.step === 'following',
    holdsPage: () => holdsPage(swipe),
    go: (way) => {
      ask?.();
      if (!settings.enabled || swipe.step === 'following') return;
      const { move, word } = settings.ways[way];
      if (move !== undefined) {
        leave(way, move);
        return;
      }
      if (!settings.still) {
        const { x, y } = outOf(way, { width: NUDGE, height: NUDGE });
        picture.slide({ x, y }, SETTLE_MS / 3, { done: settle });
      }
      showEdge(way, word);
    },
    arrive: () => {
      // The person is already on to the one after it: let that slide finish.
      if (ask !== undefined) return;
      after(0, undefined);
      quiet();
      const left = lastLeft;
      lastLeft = undefined;
      if (settings.still || left === undefined || Date.now() > left.until) {
        picture.slide(NOWHERE, 0);
        return;
      }
      picture.slide(NOWHERE, ARRIVE_MS, { from: outOf(OPPOSITE[left.way], picture.size()) });
    },
    stop: () => {
      after(0, undefined);
      ask = undefined;
      swipe = OVER;
    },
  };
}
