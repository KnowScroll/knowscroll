import { createSwipeDriver } from './driver';
import type { Beside, Picture, SwipeSettings, Told } from './driver.types';
import { NOWHERE, type Offset } from './swipe';
import { waysOf, type Move } from './ways';

const SIZE = { width: 360, height: 692 };

/** A picture whose slides end when the test says so. */
function fakePicture() {
  let now: Offset = NOWHERE;
  let done: (() => void) | undefined;
  const slides: { from: Offset; to: Offset }[] = [];
  const picture: Picture = {
    size: () => SIZE,
    at: () => now,
    put: (offset) => {
      now = offset;
      done = undefined;
    },
    slide: (to, ms, options = {}) => {
      if (ms > 0) slides.push({ from: options.from ?? now, to });
      now = to;
      done = options.done;
    },
  };
  const finish = () => {
    const act = done;
    done = undefined;
    act?.();
  };
  return { picture, slides, finish, at: () => now };
}

function setup(overrides: Partial<SwipeSettings> = {}) {
  const moves: Move[] = [];
  const told: (Told | undefined)[] = [];
  const shown: (Beside | undefined)[] = [];
  const settings: SwipeSettings = {
    ways: waysOf({ on: 'reel', before: undefined, parts: { next: 'Part 2', previous: undefined } }),
    enabled: true,
    still: false,
    swapsInPlace: false,
    beside: {},
    onHint: undefined,
    onMove: (move) => moves.push(move),
    onFollow: undefined,
    ...overrides,
  };
  const fake = fakePicture();
  const driver = createSwipeDriver(settings, {
    tell: (word) => told.push(word),
    show: (beside) => shown.push(beside),
  });
  driver.place(fake.picture);
  const finger = (x: number, y: number, at: number) => ({ x, y, at });
  const down = () =>
    driver.begin({
      finger: finger(180, 350, 0),
      screenWidth: 360,
      size: SIZE,
      ends: { top: true, end: true },
      scrollsSideways: false,
    });
  const swipe = (x: number, y: number) => {
    down();
    driver.move(finger(180 + x / 2, 350 + y / 2, 30));
    driver.move(finger(180 + x, 350 + y, 60));
    driver.release(finger(180 + x, 350 + y, 70));
  };
  return { ...fake, driver, moves, told, shown, settings, down, finger, swipe };
}

beforeEach(() => jest.useFakeTimers());
afterEach(() => {
  // The next frame reads the way the last picture left; a test must not hand it to the next test.
  jest.advanceTimersByTime(5000);
  jest.useRealTimers();
});

test('one swipe asks once, and the picture leaves the way of the finger', () => {
  const { swipe, moves, slides, finish } = setup();
  swipe(0, -200);
  finish();
  expect(moves).toEqual(['next-topic']);
  expect(slides).toEqual([{ from: { x: 0, y: -190 }, to: { x: 0, y: -SIZE.height } }]);
});

test('what takes its place in the same frame is asked for once this one is out of sight, and comes in behind it', () => {
  const { swipe, moves, slides, finish, driver, at } = setup({ swapsInPlace: true });
  swipe(0, -200);
  expect(moves).toEqual([]);
  finish();
  expect(moves).toEqual(['next-topic']);
  driver.arrive('next');
  expect(slides.at(-1)).toEqual({ from: { x: 0, y: SIZE.height }, to: NOWHERE });
  expect(at()).toEqual(NOWHERE);
});

test('a second quick finger does not wait for the slide of the first', () => {
  const { swipe, moves, driver } = setup({ swapsInPlace: true });
  swipe(0, -200);
  swipe(0, -200);
  expect(moves).toEqual(['next-topic']);
  driver.arrive('next');
  driver.go('up');
  driver.go('up');
  expect(moves).toEqual(['next-topic', 'next-topic', 'next-topic']);
});

test('a frame that is new comes in from the side the last one left the room on, once and only soon after', () => {
  const first = setup();
  first.swipe(-200, 0);
  const second = setup();
  second.driver.arrive('next');
  expect(second.slides).toEqual([{ from: { x: SIZE.width, y: 0 }, to: NOWHERE }]);
  const third = setup();
  third.driver.arrive('next');
  expect(third.slides).toEqual([]);
  first.driver.stop();
  const fourth = setup();
  fourth.swipe(-200, 0);
  fourth.driver.stop();
  jest.advanceTimersByTime(4000);
  third.driver.arrive('next');
  expect(third.slides).toEqual([]);
});

test('what a person opens after Back has no side to come from: Back leads to what is there already', () => {
  const ways = waysOf({
    on: 'scroll',
    next: undefined,
    hasBack: true,
    parts: { next: undefined, previous: undefined },
  });
  const back = () => {
    const scroll = setup({ ways });
    scroll.driver.go('down');
    scroll.driver.stop();
    expect(scroll.moves).toEqual(['back']);
  };
  back();
  const cover = setup();
  cover.driver.arrive('cover');
  expect(cover.slides).toEqual([{ from: { x: 0, y: -SIZE.height }, to: NOWHERE }]);
  back();
  jest.advanceTimersByTime(1000);
  const opened = setup();
  opened.driver.arrive('something else');
  expect(opened.slides).toEqual([]);
});

test('when nothing comes the picture is back soon, and nobody is left with an empty screen', () => {
  const { swipe, finish, at } = setup();
  swipe(0, -200);
  finish();
  expect(at()).toEqual({ x: 0, y: -SIZE.height });
  jest.advanceTimersByTime(700);
  expect(at()).toEqual(NOWHERE);
});

test('a direction that leads nowhere gives way, says why, and goes back', () => {
  const { swipe, moves, told, at } = setup();
  swipe(200, 0);
  expect(moves).toEqual([]);
  expect(at()).toEqual(NOWHERE);
  expect(told.at(-1)).toEqual({ way: 'right', word: 'This is where it starts', isEdge: true, clear: 1 });
  jest.advanceTimersByTime(1000);
  expect(told.at(-1)).toBeUndefined();
});

test('a dropped finger moves nothing, even when it goes on', () => {
  const { driver, down, finger, moves, at } = setup();
  down();
  driver.move(finger(180, 200, 40));
  expect(driver.isFollowing()).toBe(true);
  driver.drop();
  driver.move(finger(180, 50, 60));
  driver.release(finger(180, 50, 70));
  expect(moves).toEqual([]);
  expect(at()).toEqual(NOWHERE);
});

test('a sheet that opens under the finger ends the swipe', () => {
  const { driver, down, finger, moves, settings } = setup();
  down();
  driver.move(finger(180, 200, 40));
  driver.update({ ...settings, enabled: false });
  driver.release(finger(180, 100, 60));
  driver.go('up');
  expect(moves).toEqual([]);
});

test('with reduced motion nothing slides, and the same things happen', () => {
  const { swipe, driver, moves, slides, told } = setup({ still: true, swapsInPlace: true });
  swipe(0, -200);
  driver.go('left');
  driver.go('right');
  driver.arrive('next');
  expect(moves).toEqual(['next-topic', 'next-part']);
  expect(slides).toEqual([]);
  expect(told).toContainEqual({ way: 'right', word: 'This is where it starts', isEdge: true, clear: 1 });
});

test('a meter hears how far the pull is, and that it is over', () => {
  const heard: (readonly [string | undefined, number])[] = [];
  const { down, driver, finger } = setup({ onFollow: (way, share) => heard.push([way, share]) });
  down();
  driver.move(finger(180, 350 - 10 - 0.1 * SIZE.height, 400));
  driver.release(finger(180, 340, 800));
  expect(heard[0]?.[0]).toBe('up');
  expect(heard[0]?.[1]).toBeCloseTo(0.5);
  expect(heard.at(-1)).toEqual([undefined, 0]);
});

const GONE = -SIZE.height - 8;

test('a neighbour is there from the first move until the picture is back, and then there is no word', () => {
  const { down, driver, finger, shown, told, finish } = setup({ beside: { up: { key: 'two' } } });
  driver.arrive('one');
  down();
  driver.move(finger(180, 345, 10));
  expect(shown).toEqual([]);
  driver.move(finger(180, 200, 400));
  driver.move(finger(180, 190, 500));
  expect(shown).toEqual([{ way: 'up', of: 'one' }]);
  expect(told.at(-1)).toBeUndefined();
  driver.move(finger(180, 500, 600));
  expect(shown.at(-1)).toBeUndefined();
  driver.move(finger(180, 300, 700));
  driver.move(finger(180, 320, 900));
  driver.release(finger(180, 330, 1000));
  expect(shown.at(-1)).toEqual({ way: 'up', of: 'one' });
  finish();
  expect(shown.at(-1)).toBeUndefined();
});

test('a neighbour that is whole takes its place first; then it is asked for, and nothing slides in again', () => {
  const { swipe, moves, slides, finish, driver, at } = setup({ beside: { up: { key: 'two', whole: true } } });
  swipe(0, -200);
  expect(moves).toEqual([]);
  expect(slides).toEqual([{ from: { x: 0, y: -190 }, to: { x: 0, y: GONE } }]);
  finish();
  expect(moves).toEqual(['next-topic']);
  driver.arrive('two');
  expect(slides.at(-1)?.from).toEqual(NOWHERE);
  expect(at()).toEqual(NOWHERE);
});

test('a finger that takes the next picture before it is at rest finds it where it was drawn', () => {
  const { swipe, down, slides, picture, driver } = setup({ beside: { up: { key: 'two', whole: true } } });
  swipe(0, -200);
  picture.put({ x: 0, y: -400 });
  down();
  driver.arrive('two');
  expect(slides.at(-1)).toEqual({ from: { x: 0, y: -400 - GONE }, to: NOWHERE });
  picture.put({ x: 0, y: 300 });
  expect(driver.isAway()).toBe(true);
  picture.put(NOWHERE);
  expect(driver.isAway()).toBe(false);
});

test('two quick keys go on from one picture to the one after it without a jump', () => {
  const { driver, moves, slides, picture, settings, finish } = setup({ beside: { up: { key: 'two', whole: true } } });
  driver.arrive('one');
  driver.go('up');
  picture.put({ x: 0, y: -300 });
  driver.go('up');
  expect(moves).toEqual(['next-topic']);
  driver.update({ ...settings, beside: { up: { key: 'three', whole: true } } });
  picture.put({ x: 0, y: -300 });
  driver.arrive('two');
  expect(slides.at(-1)).toEqual({ from: { x: 0, y: -300 - GONE }, to: { x: 0, y: GONE } });
  finish();
  expect(moves).toEqual(['next-topic', 'next-topic']);
});

test('one that peeks already has a shorter way to go', () => {
  const { swipe, slides } = setup({ beside: { up: { key: 'two', peek: 92 } } });
  swipe(0, -200);
  expect(slides.at(-1)?.to).toEqual({ x: 0, y: -SIZE.height + 92 });
});

test('the next frame begins where the neighbour was, and stands still when that one was in its place', () => {
  const first = setup({ beside: { up: { key: 'panel' } } });
  first.swipe(0, -200);
  expect(first.moves).toEqual(['next-topic']);
  first.picture.put({ x: 0, y: -500 });
  first.driver.stop();
  first.picture.put(NOWHERE);
  const second = setup();
  second.driver.arrive('reel');
  expect(second.slides).toEqual([{ from: { x: 0, y: -500 - GONE }, to: NOWHERE }]);
  first.swipe(0, -200);
  first.finish();
  first.driver.stop();
  const third = setup();
  third.driver.arrive('reel');
  expect(third.slides.at(-1)?.from).toEqual(NOWHERE);
});

test('what stands for the next one stays while the server is slow, and goes when it had nothing', () => {
  const { driver, swipe, finish, settings, at } = setup({ beside: { up: { key: 'panel' } } });
  swipe(0, -200);
  finish();
  driver.update({ ...settings, enabled: false });
  jest.advanceTimersByTime(5000);
  expect(at()).toEqual({ x: 0, y: GONE });
  driver.update({ ...settings, enabled: true });
  expect(at()).toEqual(NOWHERE);
});

test('with reduced motion no neighbour is drawn, and the word is there', () => {
  const { down, driver, finger, shown, told } = setup({ still: true, beside: { up: { key: 'two' } } });
  down();
  driver.move(finger(180, 200, 100));
  expect(shown).toEqual([]);
  expect(told.at(-1)).toMatchObject({ way: 'up', word: 'Something new' });
});

describe('the hint that there are parts', () => {
  const hinted = (overrides: Partial<SwipeSettings> = {}) => {
    const onHint = jest.fn();
    const frame = setup({ onHint, beside: { left: { key: 'part' } }, ...overrides });
    frame.driver.arrive('one');
    frame.driver.hint();
    return { ...frame, onHint };
  };

  test('leans to the next part once, and comes back', () => {
    const { onHint, at, shown, finish, driver } = hinted();
    jest.advanceTimersByTime(790);
    expect(at()).toEqual(NOWHERE);
    jest.advanceTimersByTime(20);
    expect(at()).toEqual({ x: -32, y: 0 });
    expect(shown.at(-1)).toEqual({ way: 'left', of: 'one' });
    expect(onHint).toHaveBeenCalledTimes(1);
    jest.advanceTimersByTime(1500);
    finish();
    expect(at()).toEqual(NOWHERE);
    expect(shown.at(-1)).toBeUndefined();
    driver.hint();
    jest.advanceTimersByTime(5000);
    expect(onHint).toHaveBeenCalledTimes(1);
  });

  test('stays away from whoever has seen it, touches it, reads on, or wants no motion, and where there is no next part', () => {
    const lone = waysOf({ on: 'reel', before: undefined, parts: { next: undefined, previous: undefined } });
    const quiet = [hinted({ onHint: undefined }), hinted({ still: true }), hinted({ ways: lone })];
    const touched = hinted();
    touched.down();
    const reads = hinted();
    reads.driver.leaveBe();
    reads.driver.hint();
    const covered = hinted();
    covered.driver.stopHint();
    jest.advanceTimersByTime(3000);
    for (const { slides, onHint } of [...quiet, touched, reads, covered]) {
      expect(slides).toEqual([]);
      expect(onHint).not.toHaveBeenCalled();
    }
    covered.driver.hint();
    jest.advanceTimersByTime(810);
    expect(covered.onHint).toHaveBeenCalledTimes(1);
  });

  test('is not needed any more by whoever goes to a part without it', () => {
    const { driver, onHint } = hinted();
    driver.go('up');
    expect(onHint).not.toHaveBeenCalled();
    driver.go('left');
    expect(onHint).toHaveBeenCalledTimes(1);
  });

  test('gives way to a finger that comes while it leans', () => {
    const { at, down } = hinted();
    jest.advanceTimersByTime(810);
    expect(at()).toEqual({ x: -32, y: 0 });
    down();
    expect(at()).toEqual(NOWHERE);
  });
});
