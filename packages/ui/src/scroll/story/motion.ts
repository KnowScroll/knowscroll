import { groundAt, isAtEnd, paragraphAt, positionAt, type Page, type PageShape } from './page';
import { clamp } from './numbers';
import { shareGoal, shareOpacity } from './looks';
import type { PictureView } from './stage/view';

/** Everything that moves with the thumb, at one moment. */
export interface Look extends PictureView {
  /** How much of what comes next is on the screen, in pixels. */
  readonly peeked: number;
  /** How much of the Scroll has been read, 0 to 1. */
  readonly read: number;
}

/**
 * What moves while a Scroll is read, without React and without a browser. The page says how far it is scrolled, a clock says how much
 * time has passed, and whoever listens is told how things look now. The picture follows the thumb a little softly.
 */
export interface Motion {
  /** The page has been measured, again perhaps. `shares` are the paragraphs whose words change between two shares. */
  readonly lay: (page: Page, shape: PageShape, shares: ReadonlySet<number>) => void;
  readonly scrolled: (top: number) => void;
  /** Goes to where the page is, without a way in between: after opening at a place, and for a reader who wants stills. */
  readonly settle: () => void;
  /**
   * A clock has begun to call `step`, until the function it gets back is called. It may stop when all has arrived: `wake` tells it when
   * there is something to do again. Without a clock the slider moves the picture at once.
   */
  readonly clocked: (wake: () => void) => () => void;
  /** Nothing is on its way: time alone changes only what moves for ever. */
  readonly arrived: () => boolean;
  /** Time has passed. */
  readonly step: (seconds: number) => void;
  /** The thumb takes the slider between the shares, moves it by a part of its way, and lets go: it goes to the end that is nearer. */
  readonly holdShare: () => void;
  readonly moveShare: (by: number) => void;
  readonly dropShare: () => void;
  /** A tap or a key sends it to one end. */
  readonly sendShare: (end: 0 | 1) => void;
  readonly now: () => Look;
  /** The position of the page itself, which the picture is on its way to. */
  readonly position: () => number;
  readonly paragraph: () => number | null;
  /** All of it has been read. */
  readonly ended: () => boolean;
  readonly follow: (listener: (look: Look) => void) => () => void;
}

const SOFTNESS = 16;
/** Further than this the picture does not travel through everything in between. */
const LEAP = 2.5;
const NEAR = 0.0005;
const LONGEST_STEP = 0.05;
/** How fast the shares change: slowly by themselves, so that it is seen, and at once for a thumb that lets go. */
const WALK = 2.6;
const SNAP = 14;

const towards = (from: number, to: number, share: number): number =>
  Math.abs(to - from) < NEAR ? to : from + (to - from) * share;

export function createMotion(coverGround: number): Motion {
  const listeners = new Set<(look: Look) => void>();
  let laid: { readonly page: Page; readonly shape: PageShape; readonly shares: ReadonlySet<number> } | null = null;
  let top = 0;
  let time = 0;
  let position = 0;
  let share = 0;
  /** Where the reader has put the slider, until the paragraph is left. `grabbed` is where the thumb took it, while it holds it. */
  let pulled: { readonly to: number; readonly grabbed: number | null } | null = null;
  let wakeClock: (() => void) | null = null;

  const wanted = (): number => (laid === null ? 0 : positionAt(laid.page, top));
  const now = (): Look => {
    if (laid === null) return { position: 0, share: 0, ground: coverGround, time, peeked: 0, read: 0 };
    const { page, shape } = laid;
    const peeked = clamp(top + shape.height - page.end, 0, shape.peek);
    return {
      position,
      share,
      time,
      peeked,
      read: position / page.rows.length,
      ground: groundAt(page, position, shape.height),
    };
  };
  const tell = (): void => {
    const look = now();
    for (const listener of listeners) listener(look);
  };
  const shareRow = (): number | undefined =>
    laid === null ? undefined : [...laid.shares].find((index) => shareOpacity(position, index) > 0);
  const wantedShare = (index: number | undefined): number =>
    index === undefined ? 0 : (pulled?.to ?? shareGoal(position, index));
  const followShare = (soft: number | null): void => {
    const index = shareRow();
    const to = wantedShare(index);
    if (index === undefined) {
      share = to;
      pulled = null;
      return;
    }
    share = soft === null || typeof pulled?.grabbed === 'number' ? to : towards(share, to, soft);
  };
  const settle = (): void => {
    position = wanted();
    followShare(null);
    tell();
  };
  const pull = (next: typeof pulled): void => {
    pulled = next;
    if (wakeClock === null) settle();
    else wakeClock();
  };

  return {
    lay(page, shape, shares) {
      laid = { page, shape, shares };
      tell();
      wakeClock?.();
    },
    scrolled(next) {
      top = next;
      wakeClock?.();
    },
    settle,
    clocked(wake) {
      wakeClock = wake;
      return () => {
        wakeClock = null;
      };
    },
    arrived: () => position === wanted() && share === wantedShare(shareRow()),
    step(seconds) {
      const passed = Math.min(LONGEST_STEP, seconds);
      const to = wanted();
      time += passed;
      position = Math.abs(to - position) > LEAP ? to : towards(position, to, 1 - Math.exp(-passed * SOFTNESS));
      followShare(1 - Math.exp(-passed * (pulled === null ? WALK : SNAP)));
      tell();
    },
    holdShare() {
      pull({ to: share, grabbed: share });
    },
    moveShare(by) {
      if (typeof pulled?.grabbed === 'number') pull({ to: clamp(pulled.grabbed + by), grabbed: pulled.grabbed });
    },
    dropShare() {
      if (pulled !== null) pull({ to: Math.round(pulled.to), grabbed: null });
    },
    sendShare(end) {
      pull({ to: end, grabbed: null });
    },
    now,
    position: wanted,
    ended: () => laid !== null && isAtEnd(laid.page, top),
    paragraph: () => {
      const index = paragraphAt(wanted());
      return laid === null || index === null ? null : Math.min(index, laid.page.rows.length - 1);
    },
    follow(listener) {
      listeners.add(listener);
      listener(now());
      return () => listeners.delete(listener);
    },
  };
}
