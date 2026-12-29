import type { Drawing, Picture, SwipeDriver, SwipeSettings } from './driver.types';
import { createHint } from './hint';
import { besideTo, minus, type Neighbour } from './neighbour';
import {
  NOWHERE,
  OVER,
  SLOP,
  beginSwipe,
  endSwipe,
  followingOf,
  holdsPage,
  moveSwipe,
  outOf,
  type Caught,
  type Offset,
  type Swipe,
} from './swipe';
import type { Move, Way } from './ways';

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
/** How far a picture with parts leans to the side, the first time a person meets one. */
const LEAN = 32;
/** The next one comes in from its side only if it is there this soon after the last one left. */
const FOLLOWS_MS = 3000;
/** What Back returns to is there already. A picture that comes later than this was opened by the person, and has no side to come from. */
const BACK_FOLLOWS_MS = 600;

/** The way the last picture left. Each Reel and each Scroll has a frame of its own, so the next frame reads it here. */
interface Left {
  readonly way: Way;
  readonly until: number;
  /** How far the one beside it still was from its place. The next one begins there. */
  readonly rest: (() => Offset) | undefined;
}
let lastLeft: Left | undefined;

const OPPOSITE: Readonly<Record<Way, Way>> = { up: 'down', down: 'up', left: 'right', right: 'left' };

/** A neighbour that is drawn, and where the picture is once that one has its place. */
interface Placed extends Neighbour {
  readonly way: Way;
  readonly to: Offset;
}

/** Before the frame is laid out nothing moves. */
const unplaced: Picture = {
  size: () => ({ width: 0, height: 0 }),
  at: () => NOWHERE,
  put: () => undefined,
  slide: (_to, _ms, { done } = {}) => done?.(),
};

/** Joins the rules of a swipe to the picture that moves. The same on every platform. */
export function createSwipeDriver(first: SwipeSettings, { tell, show }: Drawing): SwipeDriver {
  let picture = unplaced;
  let settings = first;
  let item = '';
  let swipe: Swipe = OVER;
  let caught: Caught | undefined;
  let beside: Placed | undefined;
  /** The neighbour that was there when the next one was asked for. */
  let awaited: Placed | undefined;
  /** Asks for the next one now. Set while the picture leaves and the next one has not been asked for. */
  let ask: (() => void) | undefined;
  let leaving: Way | undefined;
  let left: Left | undefined;
  /** The next one is late, and what stands in its place stays until the screen has an answer. */
  let isLate = false;
  let later: ReturnType<typeof setTimeout> | undefined;

  const after = (ms: number, act: (() => void) | undefined) => {
    clearTimeout(later);
    later = act === undefined ? undefined : setTimeout(act, ms);
  };
  const showBeside = (way: Way | undefined) => {
    if (way === beside?.way) return;
    const next = way === undefined || settings.still ? undefined : settings.beside[way];
    if (way === undefined || next === undefined) {
      if (beside !== undefined) show(undefined);
      beside = undefined;
      return;
    }
    beside = { ...next, way, to: besideTo(way, picture.size(), next) };
    show({ way, of: item });
  };
  const settle = () => {
    if (!settings.still) picture.slide(NOWHERE, SETTLE_MS, { done: () => showBeside(undefined) });
  };
  const quiet = () => {
    tell(undefined);
    settings.onFollow?.(undefined, 0);
  };
  const comeBack = () => {
    isLate = false;
    awaited = undefined;
    lastLeft = undefined;
    quiet();
    settle();
  };
  const hint = createHint(() => {
    const { enabled, still, ways, onHint } = settings;
    if (onHint === undefined || !enabled || still || ways.left.move === undefined) return false;
    if (swipe.step !== 'over' || ask !== undefined) return false;
    showBeside('left');
    picture.slide({ x: -LEAN, y: 0 }, SETTLE_MS);
    onHint();
    return true;
  }, settle);

  const goOut = (way: Way, from?: Offset) => {
    showBeside(way);
    const options = { done: () => ask?.(), ...(from === undefined ? {} : { from }) };
    if (beside === undefined) picture.slide(outOf(way, picture.size()), LEAVE_MS, options);
    else picture.slide(beside.to, ARRIVE_MS, options);
  };
  const leave = (way: Way, move: Move) => {
    const { still, swapsInPlace, onMove, onHint } = settings;
    // Whoever goes to a part has found out that there are parts.
    if (way === 'left' || way === 'right') onHint?.();
    const { width, height } = picture.size();
    if (still || width === 0 || height === 0) {
      quiet();
      onMove(move);
      return;
    }
    showBeside(way);
    const next = beside;
    left = {
      way,
      until: Date.now() + (move === 'back' ? BACK_FOLLOWS_MS : FOLLOWS_MS),
      rest: next && (() => minus(picture.at(), next.to)),
    };
    lastLeft = left;
    leaving = way;
    const request = () => {
      ask = undefined;
      awaited = next;
      after(WAIT_MS, () => {
        if (next === undefined || settings.enabled) comeBack();
        else isLate = true;
      });
      onMove(move);
    };
    if (swapsInPlace || next?.whole === true) ask = request;
    else request();
    goOut(way);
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
    showBeside(lead.move === undefined ? undefined : way);
    const away = Math.max(Math.abs(offset.x), Math.abs(offset.y));
    const clear = still ? Math.min(1, share * 2) : Math.min(1, Math.max(0, (away - 34) / 26));
    // What comes in says by itself what it is.
    tell(beside === undefined ? { way, word: lead.word, isEdge: lead.move === undefined, clear } : undefined);
    onFollow?.(way, share);
  };

  /** The neighbour is the picture now. It is drawn at the same spot as before, and goes on from there. */
  const land = ({ to }: Placed) => {
    const from = minus(picture.at(), to);
    awaited = undefined;
    beside = undefined;
    // The person is already on to the one after it.
    if (ask !== undefined && leaving !== undefined) {
      goOut(leaving, from);
      return;
    }
    after(0, undefined);
    lastLeft = undefined;
    show(undefined);
    quiet();
    picture.slide(NOWHERE, SETTLE_MS, { from });
  };

  return {
    place: (next) => {
      picture = next;
    },
    update: (next) => {
      settings = next;
      if (isLate && next.enabled) comeBack();
    },
    begin: (start) => {
      hint.end();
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
    isAway: () => {
      const { x, y } = picture.at();
      return Math.hypot(x, y) > SLOP;
    },
    holdsPage: () => holdsPage(swipe),
    go: (way) => {
      hint.end();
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
    arrive: (itemKey) => {
      item = itemKey;
      isLate = false;
      if (awaited?.key === itemKey) {
        land(awaited);
        return;
      }
      // The person is already on to the one after it: let that slide finish.
      if (ask !== undefined) return;
      after(0, undefined);
      quiet();
      showBeside(undefined);
      const last = lastLeft;
      lastLeft = undefined;
      if (settings.still || last === undefined || Date.now() > last.until) {
        picture.slide(NOWHERE, 0);
        return;
      }
      const from = last.rest?.() ?? outOf(OPPOSITE[last.way], picture.size());
      picture.slide(NOWHERE, ARRIVE_MS, { from });
    },
    hint: hint.start,
    stopHint: hint.stop,
    leaveBe: hint.end,
    stop: () => {
      hint.stop();
      after(0, undefined);
      ask = undefined;
      swipe = OVER;
      // The frame goes, and the next one still asks where its neighbour was.
      if (left !== undefined && left === lastLeft && left.rest !== undefined) {
        const rest = left.rest();
        lastLeft = { ...left, rest: () => rest };
      }
    },
  };
}
