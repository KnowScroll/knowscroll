import { createLate } from './late';

beforeEach(() => jest.useFakeTimers());
afterEach(() => jest.useRealTimers());

/** A file that arrives only when the test lets it, over a network that the test turns off and on. */
function lateFile({ online = true } = {}) {
  const world = { arrives: false, online, waiting: new Set<() => void>() };
  const fetch = jest.fn(() => (world.arrives ? Promise.resolve('drawings') : Promise.reject(new Error('lost'))));
  const late = createLate(fetch, { isOn: () => world.online, whenBack: (callback) => world.waiting.add(callback) });
  const told = jest.fn();
  late.follow(told);
  const comesBack = () => {
    world.online = true;
    const callbacks = [...world.waiting];
    world.waiting.clear();
    for (const callback of callbacks) callback();
  };
  return { world, fetch, late, told, comesBack };
}

it('loads once for everybody who asks', async () => {
  const { world, fetch, late, told } = lateFile();
  world.arrives = true;
  late.load();
  late.load();
  await jest.runAllTimersAsync();
  late.load();
  expect([late.now(), late.missing()]).toEqual(['drawings', false]);
  expect([fetch, told].map((each) => each.mock.calls.length)).toEqual([1, 1]);
});

it('tries again by itself after a short wait', async () => {
  const { world, fetch, late } = lateFile();
  late.load();
  await jest.advanceTimersByTimeAsync(500);
  world.arrives = true;
  expect(fetch).toHaveBeenCalledTimes(1);
  await jest.advanceTimersByTimeAsync(500);
  expect([late.now(), late.missing()]).toEqual(['drawings', false]);
});

it('gives up after three tries and says it is missing, until it does come', async () => {
  const { world, fetch, late, told } = lateFile();
  late.load();
  await jest.advanceTimersByTimeAsync(600_000);
  expect(fetch).toHaveBeenCalledTimes(3);
  expect([late.missing(), told.mock.calls.length]).toEqual([true, 1]);
  world.arrives = true;
  late.load();
  await jest.runAllTimersAsync();
  expect([late.now(), late.missing()]).toEqual(['drawings', false]);
});

it('does not say so while there is no network, and tries again when it returns', async () => {
  const { world, fetch, late, comesBack } = lateFile({ online: false });
  late.load();
  await jest.advanceTimersByTimeAsync(600_000);
  expect([fetch.mock.calls.length, late.missing()]).toEqual([3, false]);
  world.arrives = true;
  comesBack();
  await jest.runAllTimersAsync();
  expect(late.now()).toBe('drawings');
});
