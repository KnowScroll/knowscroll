import { onBeat } from './picture-clock';

/** The browser's "before the next picture", moved by hand. */
let waiting: FrameRequestCallback[] = [];
const turn = (at: number) => {
  const now = waiting;
  waiting = [];
  for (const run of now) run(at);
};

beforeEach(() => {
  waiting = [];
  jest.spyOn(window, 'requestAnimationFrame').mockImplementation((run) => waiting.push(run));
  jest.spyOn(window, 'cancelAnimationFrame').mockImplementation(() => {
    waiting = [];
  });
});
afterEach(() => jest.restoreAllMocks());

test('one clock for everybody, 25 times a second', () => {
  const seen: number[] = [];
  const also: number[] = [];
  const stop = onBeat((at) => seen.push(at));
  const stopAlso = onBeat((at) => also.push(at));
  expect(waiting).toHaveLength(1);
  for (let at = 1000; at < 2000; at += 1000 / 60) turn(at);
  expect(seen.length).toBeGreaterThanOrEqual(24);
  expect(seen.length).toBeLessThanOrEqual(31);
  expect(also).toEqual(seen);
  stop();
  stopAlso();
});

test('it stands still when nobody needs it, and starts again', () => {
  const run = jest.fn();
  const stop = onBeat(run);
  turn(1000);
  stop();
  expect(waiting).toHaveLength(0);
  expect(run).toHaveBeenCalledTimes(1);
  const stopAgain = onBeat(run);
  expect(waiting).toHaveLength(1);
  turn(5000);
  expect(run).toHaveBeenCalledTimes(2);
  stopAgain();
});
