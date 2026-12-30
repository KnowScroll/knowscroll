import { createMotion, type Look } from './motion';
import { pageOf, scrolledAt, type PageShape } from './page';

const shape: PageShape = { height: 692, unit: 360 / 412, beside: false, safeBottom: 0, peek: 92 };
const page = pageOf(
  [0, 1, 2, 3, 4, 5].map((index) => ({
    kind: index === 5 ? 'last' : 'told',
    height: 114,
    shares: index === 2,
    card: 0,
  })),
  shape,
);
function open() {
  const motion = createMotion(553);
  const wake = jest.fn();
  const stopClock = motion.clocked(wake);
  motion.lay(page, shape, new Set([2]));
  const go = (position: number) => motion.scrolled(scrolledAt(page, position));
  const wait = (seconds: number) => {
    for (let passed = 0; passed < seconds; passed += 1 / 60) motion.step(1 / 60);
  };
  return { motion, go, wait, wake, stopClock };
}

test('the picture follows the page softly and arrives', () => {
  const { motion, go, wait } = open();
  go(1);
  motion.step(1 / 60);
  expect(motion.now().position).toBeGreaterThan(0);
  expect(motion.now().position).toBeLessThan(1);
  wait(1);
  expect(motion.now().position).toBe(1);
});

test('a long way is a leap, so that the reader does not see every picture fly by', () => {
  const { motion, go } = open();
  go(5);
  motion.step(1 / 60);
  expect(motion.now().position).toBe(5);
});

test('what is read follows the page and not the picture', () => {
  const { motion, go } = open();
  expect(motion.paragraph()).toBeNull();
  go(2);
  expect(motion.paragraph()).toBe(1);
});

test('the shares change by themselves, the thumb may take them, and leaving the paragraph lets go', () => {
  const { motion, go, wait } = open();
  go(3);
  wait(0.5);
  expect(motion.now().share).toBeLessThan(0.9);
  wait(3);
  expect(motion.now().share).toBe(1);
  motion.holdShare();
  motion.moveShare(-0.6);
  motion.step(1 / 60);
  expect(motion.now().share).toBeCloseTo(0.4);
  motion.dropShare();
  wait(1);
  expect(motion.now().share).toBe(0);
  go(5);
  wait(1);
  go(3);
  wait(1);
  expect(motion.now().share).toBeGreaterThan(0);
});

test('a reader who wants stills gets each picture at once and no time passes', () => {
  const { motion, go } = open();
  const seen: Look[] = [];
  motion.follow((look) => seen.push(look));
  go(2);
  motion.settle();
  expect(seen.at(-1)).toMatchObject({ position: 2, time: 0 });
});

test('without a clock the slider moves the picture at once, as far as it is pulled and then to the nearer end', () => {
  const { motion, go, stopClock } = open();
  stopClock();
  const seen: number[] = [];
  go(3);
  motion.settle();
  motion.follow(({ share }) => seen.push(share));
  motion.sendShare(0);
  motion.holdShare();
  motion.moveShare(0.7);
  motion.dropShare();
  expect(seen).toEqual([1, 0, 0, 0.7, 1]);
});

test('it has arrived when neither the picture nor a share is on its way, and wakes its clock when there is more to do', () => {
  const { motion, go, wait, wake } = open();
  const woken = (what: () => void) => {
    wake.mockClear();
    what();
    return wake.mock.calls.length > 0;
  };
  expect(motion.arrived()).toBe(true);
  expect(woken(() => go(3))).toBe(true);
  expect(motion.arrived()).toBe(false);
  // The picture is there before the share, which walks slowly.
  wait(0.8);
  expect(motion.now().position).toBe(3);
  expect(motion.arrived()).toBe(false);
  wait(3);
  expect(motion.arrived()).toBe(true);
  expect(woken(() => motion.sendShare(0))).toBe(true);
  expect(motion.arrived()).toBe(false);
  wait(1);
  expect(motion.arrived()).toBe(true);
  expect(woken(() => motion.holdShare())).toBe(true);
  expect(woken(() => motion.moveShare(0.3))).toBe(true);
  wait(0.1);
  expect(motion.arrived()).toBe(true);
  expect(woken(() => motion.lay(page, { ...shape, height: 600 }, new Set([2])))).toBe(true);
});

test('the next cover is seen at the end and nowhere else', () => {
  const { motion, go } = open();
  go(5);
  expect(motion.now().peeked).toBe(0);
  go(6);
  expect(motion.now().peeked).toBe(92);
});
