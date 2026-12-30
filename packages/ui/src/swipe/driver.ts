import { createChange } from './change';
import type { Drawing, SwipeDriver, SwipeSettings } from './driver.types';
import { createHint } from './hint';
import { createOneTimer } from './one-timer';
import { createPair } from './pair';
import { OVER, beginSwipe, endSwipe, followingOf, holdsPage, moveSwipe, type Caught, type Swipe } from './swipe';
import { createTeller } from './teller';

/** Joins the rules of a swipe to the picture that moves. The same on every platform. */
export function createSwipeDriver(first: SwipeSettings, { tell, show }: Drawing): SwipeDriver {
  let settings = first;
  let swipe: Swipe = OVER;
  let caught: Caught | undefined;
  const newest = () => settings;
  // One timer for the word and for the next one that is late: whichever comes last ends the other.
  const timer = createOneTimer();
  const pair = createPair(newest, show);
  const teller = createTeller(newest, tell, timer);
  const change = createChange(newest, pair, teller, timer);

  const hint = createHint(() => {
    const { enabled, still, ways, onHint } = settings;
    if (onHint === undefined || !enabled || still || ways.left.move === undefined) return false;
    if (swipe.step !== 'over' || change.isLeaving()) return false;
    pair.lean();
    onHint();
    return true;
  }, pair.settle);

  const draw = () => {
    const following = followingOf(swipe, settings.ways, caught);
    if (following === undefined) return;
    const { way, lead, offset } = following;
    if (!settings.still) pair.put(offset);
    pair.showBeside(lead.move === undefined ? undefined : way);
    teller.follow(following, pair.beside() !== undefined);
  };

  return {
    place: pair.place,
    update: (next) => {
      settings = next;
      if (next.enabled) change.endWait();
    },
    begin: (start) => {
      hint.end();
      // A quick finger does not wait for the slide of the last one.
      change.askNow();
      swipe = settings.enabled ? beginSwipe(start) : OVER;
    },
    move: (finger) => {
      const before = swipe.step;
      swipe = moveSwipe(swipe, finger);
      if (swipe.step !== 'following') return;
      if (before !== 'following') {
        timer.clear();
        caught = { offset: pair.at(), at: finger.at };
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
          change.leave(release.way, release.move);
          return;
        case 'edge':
          pair.settle();
          teller.edge(release.way, release.word);
          return;
        case 'stay':
        case 'nothing':
          change.comeBack();
      }
    },
    drop: () => {
      const followed = swipe.step === 'following';
      swipe = OVER;
      if (followed) change.comeBack();
    },
    isFollowing: () => swipe.step === 'following',
    isAway: pair.isAway,
    holdsPage: () => holdsPage(swipe),
    go: (way) => {
      hint.end();
      change.askNow();
      if (!settings.enabled || swipe.step === 'following') return;
      const { move, word } = settings.ways[way];
      if (move !== undefined) {
        change.leave(way, move);
        return;
      }
      pair.nudge(way);
      teller.edge(way, word);
    },
    arrive: change.arrive,
    hint: hint.start,
    stopHint: hint.stop,
    leaveBe: hint.end,
    stop: () => {
      hint.stop();
      swipe = OVER;
      change.stop();
    },
  };
}
