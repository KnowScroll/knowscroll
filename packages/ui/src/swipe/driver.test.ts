import { createSwipeDriver, type Picture, type SwipeSettings, type Told } from './driver';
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
  const settings: SwipeSettings = {
    ways: waysOf({ on: 'reel', before: undefined, parts: { next: 'Part 2', previous: undefined } }),
    enabled: true,
    still: false,
    swapsInPlace: false,
    onMove: (move) => moves.push(move),
    onFollow: undefined,
    ...overrides,
  };
  const fake = fakePicture();
  const driver = createSwipeDriver(settings, (word) => told.push(word));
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
  return { ...fake, driver, moves, told, settings, down, finger, swipe };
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
  driver.arrive();
  expect(slides.at(-1)).toEqual({ from: { x: 0, y: SIZE.height }, to: NOWHERE });
  expect(at()).toEqual(NOWHERE);
});

test('a second quick finger does not wait for the slide of the first', () => {
  const { swipe, moves, driver } = setup({ swapsInPlace: true });
  swipe(0, -200);
  swipe(0, -200);
  expect(moves).toEqual(['next-topic']);
  driver.arrive();
  driver.go('up');
  driver.go('up');
  expect(moves).toEqual(['next-topic', 'next-topic', 'next-topic']);
});

test('a frame that is new comes in from the side the last one left the room on, once and only soon after', () => {
  const first = setup();
  first.swipe(-200, 0);
  const second = setup();
  second.driver.arrive();
  expect(second.slides).toEqual([{ from: { x: SIZE.width, y: 0 }, to: NOWHERE }]);
  const third = setup();
  third.driver.arrive();
  expect(third.slides).toEqual([]);
  first.driver.stop();
  const fourth = setup();
  fourth.swipe(-200, 0);
  fourth.driver.stop();
  jest.advanceTimersByTime(4000);
  third.driver.arrive();
  expect(third.slides).toEqual([]);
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
  driver.arrive();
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
