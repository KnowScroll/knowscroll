import { act, renderHook } from '@testing-library/react-native';
import { CAPTION_HOLD, MOMENT_TAIL, REDUCED_HOLD } from '../universe/voyage/galaxy/galaxy-moment';
import { SCALE_A } from '../universe/voyage/galaxy/galaxy-stops';
import { sampleGalaxy } from './galaxy-gallery-fixtures';
import { MOMENT_LEAD, useGalaxyMoment } from './galaxy-moment-play';

const fixture = sampleGalaxy(4);
/** The scene's clock when the page opened (the gallery page's film start). */
const OPENED = 4;
const BEGAN = OPENED + MOMENT_LEAD;

const play = (reducedMotion: boolean, skipAfter: number | null = null) =>
  renderHook(() =>
    useGalaxyMoment({ version: 'a', fixture, scale: SCALE_A, reducedMotion, openedAt: OPENED, skipAfter }),
  );

describe('the moment a star becomes a galaxy, played on the gallery page', () => {
  it('plays nothing where no version is asked for', async () => {
    const view = await renderHook(() =>
      useGalaxyMoment({
        version: null,
        fixture,
        scale: SCALE_A,
        reducedMotion: false,
        openedAt: OPENED,
        skipAfter: null,
      }),
    );
    expect(view.result.current).toBeNull();
  });

  it('shows the star until it begins, then plays through to the galaxy, and lets go of it after its last sentence', async () => {
    const view = await play(false);
    const moment = view.result.current!;
    expect(moment.at(OPENED)?.stage).toBe('before');
    expect(moment.at(BEGAN + 0.1)?.done).toBe(false);
    expect(moment.at(BEGAN + moment.plan.seconds)?.done).toBe(true);
    expect(moment.at(BEGAN + moment.plan.seconds + CAPTION_HOLD - 0.1)?.caption.line).toBe(2);
    expect(moment.at(BEGAN + moment.plan.seconds + MOMENT_TAIL + 0.5)).toBeUndefined();
    expect(moment.last()).toBeUndefined();
  });

  it('goes to the end on a skip, once, and never before it has begun to be drawn', async () => {
    const view = await play(false);
    const moment = view.result.current!;
    moment.skip();
    expect(moment.at(BEGAN + 1)?.done).toBe(false);
    moment.at(BEGAN + 1);
    moment.skip();
    expect(moment.at(BEGAN + 1.2)?.done).toBe(true);
    expect(moment.at(BEGAN + 1.2)?.caption.line).toBe(2);
    // A second skip after the end changes nothing.
    moment.skip();
    expect(moment.at(BEGAN + 1.4)?.done).toBe(true);
    expect(moment.at(BEGAN + 1 + MOMENT_TAIL + 0.5)).toBeUndefined();
  });

  it('marks the frame after a skip or a replay as a cut, so the deep field does not read the jump as speed', async () => {
    const view = await play(false);
    const moment = view.result.current!;
    moment.at(BEGAN + 1);
    expect(moment.cut()).toBe(false);
    moment.skip();
    moment.at(BEGAN + 1.03);
    expect(moment.cut()).toBe(true);
    moment.at(BEGAN + 1.06);
    expect(moment.cut()).toBe(false);
    moment.replay();
    moment.at(BEGAN + 1.09);
    expect(moment.cut()).toBe(true);
    moment.at(BEGAN + 1.12);
    expect(moment.cut()).toBe(false);
  });

  it('cuts at the moment a tap made by the address falls', async () => {
    const view = await play(false, 2.6);
    const moment = view.result.current!;
    moment.at(BEGAN + 2.5);
    expect(moment.cut()).toBe(false);
    moment.at(BEGAN + 2.6);
    expect(moment.cut()).toBe(true);
    moment.at(BEGAN + 2.7);
    expect(moment.cut()).toBe(false);
  });

  it('plays again from the star on a replay', async () => {
    const view = await play(false);
    const moment = view.result.current!;
    moment.at(BEGAN + 1);
    moment.skip();
    expect(moment.at(BEGAN + 1.5)?.done).toBe(true);
    await act(() => {
      moment.replay();
    });
    const again = view.result.current!;
    expect(again.at(BEGAN + 1.6)?.stage).toBe('before');
    expect(again.at(BEGAN + 1.5 + 0.3 + 2)?.done).toBe(false);
  });

  it('skips by itself where the address says a tap is made that far in (for clips)', async () => {
    const view = await play(false, 2.6);
    const moment = view.result.current!;
    expect(moment.at(BEGAN + 2.5)?.done).toBe(false);
    expect(moment.at(BEGAN + 2.6)?.done).toBe(true);
  });
});

describe('under reduced motion', () => {
  beforeEach(() => jest.useFakeTimers());
  afterEach(() => jest.useRealTimers());

  it('shows the star’s still, then the galaxy’s after the star’s shown time, then lets go of the sentence', async () => {
    const view = await play(true);
    await act(() => {
      view.result.current!.at(OPENED);
    });
    expect(view.result.current!.at(OPENED)?.stage).toBe('before');
    expect(view.result.current!.at(OPENED)?.caption.line).toBe(1);
    await act(() => {
      jest.advanceTimersByTime(REDUCED_HOLD * 1000 - 1);
    });
    expect(view.result.current!.at(OPENED)?.stage).toBe('before');
    await act(() => {
      jest.advanceTimersByTime(1);
    });
    expect(view.result.current!.still).toBe(1);
    expect(view.result.current!.at(OPENED)?.stage).toBe('after');
    expect(view.result.current!.at(OPENED)?.caption.line).toBe(2);
    await act(() => {
      jest.advanceTimersByTime(CAPTION_HOLD * 1000);
    });
    expect(view.result.current!.at(OPENED)?.caption.line).toBe(0);
    expect(view.result.current!.at(OPENED)?.done).toBe(true);
  });

  it('does not count the star’s still until it has been drawn once', async () => {
    const view = await play(true);
    await act(() => {
      jest.advanceTimersByTime(REDUCED_HOLD * 1000 * 3);
    });
    expect(view.result.current!.still).toBe(0);
  });

  it('goes to the galaxy’s still on a skip', async () => {
    const view = await play(true);
    await act(() => {
      view.result.current!.at(OPENED);
    });
    await act(() => {
      view.result.current!.skip();
    });
    expect(view.result.current!.still).toBe(1);
    expect(view.result.current!.at(OPENED)?.stage).toBe('after');
  });
});
