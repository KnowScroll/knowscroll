import { act, fireEvent, screen } from '@testing-library/react-native';
import { Animated, AppState } from 'react-native';
import type { createLate as createLateType } from './late';
import { sharesOf } from './shares';
import { phoneOf, sampleScroll, scrolledTo, showReader } from '../../test-support/story-reader';

/** The drawings come when the test says so. */
const mockArrives: (() => void)[] = [];
jest.mock('./stage/load-stage', () => {
  const { createLate } = jest.requireActual<{ createLate: typeof createLateType }>('./late');
  const svgStage = jest.requireActual<object>('./stage/svg-stage');
  const late = (value: object) =>
    createLate(() => new Promise<object>((resolve) => mockArrives.push(() => resolve(value))), {
      isOn: () => true,
      whenBack: () => undefined,
    });
  return { lateStage: late(svgStage), lateMoreThings: late({}) };
});

const frames = (seconds: number) => act(() => jest.advanceTimersByTimeAsync(seconds * 1000));
const picture = () => JSON.stringify(screen.getByTestId('story-picture', { includeHiddenElements: true }).toJSON());

beforeEach(() => {
  jest.useFakeTimers();
  Object.assign(AppState, { currentState: 'active' });
});
afterEach(() => jest.restoreAllMocks());

/** How often a part of the page is moved in so many seconds. */
async function updates(seconds: number) {
  const update = jest.spyOn(Animated.Value.prototype, 'setValue');
  update.mockClear();
  await frames(seconds);
  return update.mock.calls.length;
}

it('an open Scroll does no work in a frame while nobody touches it, and starts again when there is something to do', async () => {
  const [compared] = sharesOf(sampleScroll).keys();
  await showReader({ initialStopId: sampleScroll.paragraphs[compared!]!.id }, false);
  await frames(4);
  expect(await updates(2)).toBe(0);

  // The drawings come late, and the picture stands there without the clock.
  const none = picture();
  await act(() => mockArrives.forEach((arrives) => arrives()));
  await frames(1);
  expect(picture()).not.toBe(none);
  expect(await updates(2)).toBe(0);

  const slider = () => screen.getAllByTestId('story-share', { includeHiddenElements: true })[0]!;
  const starts = async (what: () => Promise<void>) => {
    const before = picture();
    await what();
    expect(await updates(3)).toBeGreaterThan(0);
    expect(picture()).not.toBe(before);
    expect(await updates(2)).toBe(0);
  };
  await starts(() => fireEvent(slider(), 'responderRelease', { nativeEvent: { locationX: 0 } }));
  await starts(() => fireEvent(screen.getByTestId('story-reader'), 'layout', phoneOf(560)));
  await fireEvent(screen.getByTestId('story-page'), 'scrollBeginDrag');
  await starts(() => fireEvent.scroll(screen.getByTestId('story-page'), scrolledTo(900)));
});

it('on the cover the drop falls by an animation of its own, while the cover is seen', async () => {
  const falling = { start: jest.fn(), stop: jest.fn(), reset: jest.fn() };
  const loop = jest.spyOn(Animated, 'loop').mockReturnValue(falling);
  await showReader({}, false);
  await frames(4);
  expect(await updates(2)).toBe(0);
  expect(loop).toHaveBeenCalledTimes(1);
  expect(falling.stop).not.toHaveBeenCalled();
  await fireEvent.scroll(screen.getByTestId('story-page'), scrolledTo(500));
  await frames(2);
  expect(falling.stop).toHaveBeenCalledTimes(1);
  expect(loop).toHaveBeenCalledTimes(1);
});

it('with reduced motion no drop falls', async () => {
  const loop = jest.spyOn(Animated, 'loop');
  await showReader();
  await frames(1);
  expect(loop).not.toHaveBeenCalled();
});
