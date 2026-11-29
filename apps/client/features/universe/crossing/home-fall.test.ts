import { HOME_FALL_HELD_MS, homeFallRequested, requestHomeFall, subscribeHomeFall } from './home-fall';

describe('the fall home', () => {
  beforeEach(() => jest.useFakeTimers());
  afterEach(() => jest.useRealTimers());

  it('is asked for once per film home, each a new fall, and dropped once the Universe has had time to make it', () => {
    const heard = jest.fn();
    const stop = subscribeHomeFall(heard);
    requestHomeFall();
    const first = homeFallRequested();
    expect(first).not.toBeNull();
    requestHomeFall();
    expect(homeFallRequested()).not.toBe(first);
    expect(heard).toHaveBeenCalledTimes(2);
    jest.advanceTimersByTime(HOME_FALL_HELD_MS - 1);
    expect(homeFallRequested()).not.toBeNull();
    jest.advanceTimersByTime(1);
    expect(homeFallRequested()).toBeNull();
    expect(heard).toHaveBeenCalledTimes(3);
    stop();
    requestHomeFall();
    expect(heard).toHaveBeenCalledTimes(3);
    jest.advanceTimersByTime(HOME_FALL_HELD_MS);
  });
});
