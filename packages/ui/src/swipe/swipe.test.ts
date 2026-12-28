import {
  NOWHERE,
  OVER,
  beginSwipe,
  endSwipe,
  followingOf,
  holdsPage,
  moveSwipe,
  type Caught,
  type Finger,
  type PageEnds,
  type Release,
  type Swipe,
  type SwipeStart,
} from './swipe';
import { waysOf, type Way, type Ways } from './ways';

const WIDTH = 360;
const HEIGHT = 692;
const everywhere = waysOf({ on: 'reel', before: 'topic-before', parts: { next: 'Part 3', previous: 'Part 1' } });
const nowhereElse = waysOf({ on: 'reel', before: undefined, parts: { next: undefined, previous: undefined } });
const picture: PageEnds = { top: true, end: true };
const middleOfPage: PageEnds = { top: false, end: false };

const startAt = (overrides: Partial<SwipeStart> = {}): SwipeStart => ({
  finger: { x: 180, y: 350, at: 0 },
  screenWidth: WIDTH,
  size: { width: WIDTH, height: HEIGHT },
  ends: picture,
  scrollsSideways: false,
  ...overrides,
});

/** A finger that goes by `x`, `y` at an even pace over `ms`, with a report every 16 ms. */
function drag(swipe: Swipe, from: Finger, by: { x: number; y: number }, ms: number): { swipe: Swipe; finger: Finger } {
  const steps = Math.max(1, Math.round(ms / 16));
  let finger = from;
  let now = swipe;
  for (let step = 1; step <= steps; step += 1) {
    const share = step / steps;
    finger = { x: from.x + by.x * share, y: from.y + by.y * share, at: from.at + ms * share };
    now = moveSwipe(now, finger);
  }
  return { swipe: now, finger };
}

function swiped(
  by: { x: number; y: number },
  ms: number,
  overrides: Partial<SwipeStart> = {},
  ways: Ways = everywhere,
): Release {
  const start = startAt(overrides);
  const { swipe, finger } = drag(beginSwipe(start), start.finger, by, ms);
  return endSwipe(swipe, finger, ways);
}

const FLICKS: Readonly<Record<Way, { x: number; y: number }>> = {
  up: { x: 0, y: -60 },
  down: { x: 0, y: 60 },
  left: { x: -60, y: 0 },
  right: { x: 60, y: 0 },
};
const WAYS = Object.keys(FLICKS) as readonly Way[];

describe('every cell of the table', () => {
  const places: readonly (readonly [string, Ways])[] = [
    ['a Reel with parts on both sides', everywhere],
    ['the first Reel, alone', nowhereElse],
    ['a cover', waysOf({ on: 'cover', hasBefore: true })],
    ['the first cover', waysOf({ on: 'cover', hasBefore: false })],
    [
      'a Scroll that fits the screen',
      waysOf({ on: 'scroll', next: 'Something new', hasBack: true, parts: { next: 'Part 2', previous: undefined } }),
    ],
    [
      'a Scroll in a thread',
      waysOf({ on: 'scroll', next: undefined, hasBack: true, parts: { next: undefined, previous: undefined } }),
    ],
  ];
  test.each(places.flatMap(([name, ways]) => WAYS.map((way) => [name, way, ways] as const)))(
    '%s, %s',
    (_, way, ways) => {
      const { move, word } = ways[way];
      expect(swiped(FLICKS[way], 90, {}, ways)).toEqual(
        move === undefined ? { kind: 'edge', way, word } : { kind: 'go', way, move },
      );
    },
  );
});

describe('how far and how fast', () => {
  test('a slow drag needs a fifth of the screen', () => {
    expect(swiped({ x: 0, y: -100 }, 2000)).toEqual({ kind: 'stay' });
    expect(swiped({ x: 0, y: -160 }, 2000)).toMatchObject({ kind: 'go', way: 'up' });
    expect(swiped({ x: -60, y: 0 }, 2000)).toEqual({ kind: 'stay' });
    expect(swiped({ x: -90, y: 0 }, 2000)).toMatchObject({ kind: 'go', way: 'left' });
  });

  test('a flick is enough after a short way, a twitch is not', () => {
    expect(swiped({ x: 0, y: -40 }, 60)).toMatchObject({ kind: 'go', way: 'up' });
    expect(swiped({ x: 0, y: -18 }, 16)).toEqual({ kind: 'stay' });
  });

  test('a finger that drags far, comes slowly back and lets go has changed its mind', () => {
    const start = startAt();
    const out = drag(beginSwipe(start), start.finger, { x: 0, y: -260 }, 400);
    const back = drag(out.swipe, out.finger, { x: 0, y: 100 }, 400);
    expect(endSwipe(back.swipe, back.finger, everywhere)).toEqual({ kind: 'stay' });
  });

  test('a finger that rests far out before it lifts meant it', () => {
    const start = startAt();
    const out = drag(beginSwipe(start), start.finger, { x: 0, y: -200 }, 100);
    expect(endSwipe(out.swipe, { ...out.finger, at: out.finger.at + 600 }, everywhere)).toMatchObject({
      kind: 'go',
      way: 'up',
    });
  });

  test('a finger that hardly moves is a tap', () => {
    expect(swiped({ x: 4, y: -6 }, 80)).toEqual({ kind: 'nothing' });
  });
});

describe('the direction is locked once', () => {
  test('a diagonal is up or down, and only what is clearly sideways goes to a part', () => {
    expect(swiped({ x: -100, y: -100 }, 120)).toMatchObject({ way: 'up' });
    expect(swiped({ x: -100, y: -80 }, 120)).toMatchObject({ way: 'up' });
    expect(swiped({ x: -100, y: -50 }, 120)).toMatchObject({ way: 'left' });
  });

  test('a thumb that reads a page askew never leaves it, however far across it ends', () => {
    const start = startAt({ ends: middleOfPage });
    const reading = drag(beginSwipe(start), start.finger, { x: -30, y: -40 }, 100);
    expect(reading.swipe).toEqual(OVER);
    const across = drag(reading.swipe, reading.finger, { x: -150, y: 0 }, 100);
    expect(endSwipe(across.swipe, across.finger, everywhere)).toEqual({ kind: 'nothing' });
  });

  test('a swipe that locked upwards stays upwards when the finger wanders across', () => {
    const start = startAt();
    const up = drag(beginSwipe(start), start.finger, { x: 0, y: -60 }, 60);
    const across = drag(up.swipe, up.finger, { x: -140, y: -90 }, 90);
    expect(followingOf(across.swipe, everywhere)?.offset.x).toBe(0);
    expect(endSwipe(across.swipe, across.finger, everywhere)).toMatchObject({ kind: 'go', way: 'up' });
  });
});

describe('a page that scrolls', () => {
  test('scrolls by itself, up and down, away from its ends', () => {
    expect(swiped(FLICKS.up, 90, { ends: middleOfPage })).toEqual({ kind: 'nothing' });
    expect(swiped(FLICKS.down, 90, { ends: middleOfPage })).toEqual({ kind: 'nothing' });
  });

  test('gives sideways to the parts anywhere', () => {
    expect(swiped(FLICKS.left, 90, { ends: middleOfPage })).toMatchObject({ kind: 'go', way: 'left' });
  });

  test('gives only the pull past the end it stood at when the finger went down', () => {
    const atEnd: PageEnds = { top: false, end: true };
    const atTop: PageEnds = { top: true, end: false };
    expect(swiped(FLICKS.up, 90, { ends: atEnd })).toMatchObject({ kind: 'go', way: 'up' });
    expect(swiped(FLICKS.down, 90, { ends: atEnd })).toEqual({ kind: 'nothing' });
    expect(swiped(FLICKS.down, 90, { ends: atTop })).toMatchObject({ kind: 'go', way: 'down' });
    expect(swiped(FLICKS.up, 90, { ends: atTop })).toEqual({ kind: 'nothing' });
  });

  test('stands still when a pull past its end is taken back beyond where it began', () => {
    const start = startAt({ ends: { top: false, end: true } });
    const out = drag(beginSwipe(start), start.finger, { x: 0, y: -80 }, 100);
    const back = drag(out.swipe, out.finger, { x: 0, y: 200 }, 200);
    expect(followingOf(back.swipe, everywhere)?.offset).toEqual(NOWHERE);
    expect(endSwipe(back.swipe, back.finger, everywhere)).toEqual({ kind: 'stay' });
  });

  test('is held still from the first lean past an end, and never while it can be read on', () => {
    const leaning = (ends: PageEnds, by: { x: number; y: number }) => {
      const start = startAt({ ends });
      return holdsPage(drag(beginSwipe(start), start.finger, by, 16).swipe);
    };
    expect(leaning({ top: false, end: true }, { x: 0, y: -4 })).toBe(true);
    expect(leaning({ top: false, end: true }, { x: 0, y: 4 })).toBe(false);
    expect(leaning({ top: false, end: true }, { x: 0, y: -2 })).toBe(false);
    expect(leaning(middleOfPage, { x: 0, y: -4 })).toBe(false);
    expect(leaning(middleOfPage, { x: 0, y: -40 })).toBe(false);
    expect(leaning(middleOfPage, { x: -40, y: 0 })).toBe(true);
    expect(holdsPage(OVER)).toBe(false);
  });

  test('keeps what scrolls sideways inside it', () => {
    expect(swiped(FLICKS.left, 90, { scrollsSideways: true })).toEqual({ kind: 'nothing' });
    expect(swiped(FLICKS.up, 90, { scrollsSideways: true })).toMatchObject({ kind: 'go', way: 'up' });
  });
});

describe('what is not ours', () => {
  test.each([0, 23, WIDTH - 23, WIDTH])(
    'a finger that starts %s px from the left is the Back gesture of the phone',
    (x) => {
      const finger = { x, y: 350, at: 0 };
      expect(swiped(FLICKS.left, 90, { finger })).toEqual({ kind: 'nothing' });
      expect(swiped(FLICKS.up, 90, { finger })).toEqual({ kind: 'nothing' });
    },
  );

  test('just inside the edges a swipe counts', () => {
    expect(swiped(FLICKS.right, 90, { finger: { x: 24, y: 350, at: 0 } })).toMatchObject({ kind: 'go' });
    expect(swiped(FLICKS.left, 90, { finger: { x: WIDTH - 24, y: 350, at: 0 } })).toMatchObject({ kind: 'go' });
  });

  test('after a second finger nothing the first one does counts', () => {
    const { swipe, finger } = drag(OVER, { x: 180, y: 350, at: 0 }, { x: 0, y: -300 }, 100);
    expect(followingOf(swipe, everywhere)).toBeUndefined();
    expect(endSwipe(swipe, finger, everywhere)).toEqual({ kind: 'nothing' });
  });
});

describe('the picture under the finger', () => {
  const drawn = (by: { x: number; y: number }, ms: number, ways: Ways = everywhere, caught?: Caught) => {
    const start = startAt();
    return followingOf(drag(beginSwipe(start), start.finger, by, ms).swipe, ways, caught);
  };

  test('goes as far as the finger, less the first few pixels', () => {
    expect(drawn({ x: 0, y: -110 }, 200)).toMatchObject({ way: 'up', offset: { x: 0, y: -100 } });
    expect(drawn({ x: 110, y: 0 }, 200)).toMatchObject({ way: 'right', offset: { x: 100, y: 0 } });
  });

  test('says how much of the way is done', () => {
    expect(drawn({ x: 0, y: -(10 + 0.1 * HEIGHT) }, 200)?.share).toBeCloseTo(0.5);
    expect(drawn({ x: 0, y: -400 }, 200)?.share).toBe(1);
  });

  test('gives way softly where nothing is, never more than a little', () => {
    const near = drawn({ x: -60, y: 0 }, 200, nowhereElse);
    expect(near?.lead.word).toBe('Just the one part');
    expect(near?.offset.x).toBeGreaterThan(-50);
    expect(near?.offset.x).toBeLessThan(-15);
    expect(drawn({ x: -5000, y: 0 }, 200, nowhereElse)?.offset.x).toBeGreaterThan(-170);
  });

  test('goes on from where a settling slide was caught, and what was left melts away', () => {
    const caught: Caught = { offset: { x: 0, y: 200 }, at: 0 };
    const early = drawn({ x: 0, y: -20 }, 16, everywhere, caught);
    const late = drawn({ x: 0, y: -20 }, 400, everywhere, caught);
    expect(early?.offset.y).toBeGreaterThan(100);
    expect(late?.offset.y).toBeCloseTo(-10, 0);
  });
});
