import type { SwipeSettings } from './driver.types';
import { comesFrom, forgetLeft, freezeLeft, leftBy, rememberLeft, takeLeft, type Left } from './last-left';
import { minus } from './neighbour';
import type { OneTimer } from './one-timer';
import type { Pair, Placed } from './pair';
import type { Teller } from './teller';
import type { Move, Way } from './ways';

/** The next one may still be on its way from the server. After this long the picture comes back, with the notice that says so. */
const WAIT_MS = 600;

/** One picture makes room for the next: it leaves, the next one is asked for, and that one arrives, comes late or does not come. */
export interface Change {
  readonly leave: (way: Way, move: Move) => void;
  /** The picture leaves, and the next one has not been asked for. */
  readonly isLeaving: () => boolean;
  /** Asks for the next one now, if that has not been done. */
  readonly askNow: () => void;
  readonly comeBack: () => void;
  /** The screen has an answer: it waits no longer for one that is late. */
  readonly endWait: () => void;
  readonly arrive: (itemKey: string) => void;
  readonly stop: () => void;
}

export function createChange(settings: () => SwipeSettings, pair: Pair, teller: Teller, timer: OneTimer): Change {
  /** Set while the picture leaves and the next one has not been asked for. */
  let leaving: { readonly way: Way; readonly ask: () => void } | undefined;
  /** The neighbour that was there when the next one was asked for. */
  let awaited: Placed | undefined;
  /** The next one is late, and what stands in its place stays until the screen has an answer. */
  let isLate = false;
  let left: Left | undefined;

  const askNow = () => leaving?.ask();
  const comeBack = () => {
    isLate = false;
    awaited = undefined;
    forgetLeft();
    teller.quiet();
    pair.settle();
  };
  const wait = (next: Placed | undefined) => {
    awaited = next;
    timer.after(WAIT_MS, () => {
      if (next === undefined || settings().enabled) comeBack();
      else isLate = true;
    });
  };
  const leave = (way: Way, move: Move) => {
    const { still, swapsInPlace, onMove, onHint } = settings();
    // Whoever goes to a part has found out that there are parts.
    if (way === 'left' || way === 'right') onHint?.();
    const { width, height } = pair.size();
    if (still || width === 0 || height === 0) {
      teller.quiet();
      onMove(move);
      return;
    }
    pair.showBeside(way);
    const next = pair.beside();
    left = leftBy(way, move, Date.now(), next && (() => minus(pair.at(), next.to)));
    rememberLeft(left);
    const ask = () => {
      leaving = undefined;
      wait(next);
      onMove(move);
    };
    if (swapsInPlace || next?.whole === true) leaving = { way, ask };
    else ask();
    pair.goOut(way, askNow);
  };

  /** The neighbour is the picture now. It is drawn at the same spot as before, and goes on from there. */
  const land = (neighbour: Placed) => {
    const from = pair.takeOver(neighbour);
    awaited = undefined;
    // The person is already on to the one after it.
    if (leaving !== undefined) {
      pair.goOut(leaving.way, askNow, from);
      return;
    }
    timer.clear();
    forgetLeft();
    teller.quiet();
    pair.settleFrom(from);
  };
  const arrive = (itemKey: string) => {
    pair.rename(itemKey);
    isLate = false;
    if (awaited?.key === itemKey) {
      land(awaited);
      return;
    }
    // The person is already on to the one after it: let that slide finish.
    if (leaving !== undefined) return;
    timer.clear();
    teller.quiet();
    pair.showBeside(undefined);
    const last = takeLeft();
    pair.comeIn(settings().still ? undefined : comesFrom(last, Date.now(), pair.size));
  };

  return {
    leave,
    isLeaving: () => leaving !== undefined,
    askNow,
    comeBack,
    endWait: () => {
      if (isLate) comeBack();
    },
    arrive,
    stop: () => {
      timer.clear();
      leaving = undefined;
      freezeLeft(left);
    },
  };
}
