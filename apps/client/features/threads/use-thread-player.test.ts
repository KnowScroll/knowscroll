import { act, renderHook } from '@testing-library/react-native';
import type { ReelDocument } from '@knowscroll/contracts';
import { useThreadPlayer } from './use-thread-player';

/** Which Reel an open thread plays, and what its screen does with it (D-509). */
const document = { revision: 3, durationMs: 72_000 } as ReelDocument;
const first = 'part-2';
const toggle = jest.fn();

async function opened() {
  const { result } = await renderHook(() => useThreadPlayer());
  await act(() => result.current.watch(first));
  return result;
}

/** The player stands on the screen: it plays or not, and the buttons outside it reach it. */
function stands(result: { current: ReturnType<typeof useThreadPlayer> }, playing: boolean, positionMs = 18_000) {
  result.current.positionRef.current = { capture: () => ({ positionMs, playing }) } as never;
  result.current.controlsRef.current = { toggle } as never;
}

beforeEach(() => {
  toggle.mockClear();
  jest.useFakeTimers();
});
afterEach(() => jest.useRealTimers());

describe('the Reel of an open thread', () => {
  it('plays nothing until it is watched, and starts as opening', async () => {
    const { result } = await renderHook(() => useThreadPlayer());
    expect(result.current.reel).toBeUndefined();
    await act(() => result.current.watch(first));
    expect(result.current.reel).toEqual({ assetId: first, time: 1 });
    expect(result.current.state).toBe('opening');
  });

  it('watched again plays on when it stood still, and is left alone while it plays', async () => {
    const result = await opened();
    await act(() => result.current.onState('paused'));
    stands(result, false);
    await act(() => result.current.watch(first));
    await act(() => jest.runAllTimers());
    expect(toggle).toHaveBeenCalledTimes(1);
    expect(result.current.reel).toEqual({ assetId: first, time: 1 });

    stands(result, true);
    await act(() => result.current.watch(first));
    await act(() => jest.runAllTimers());
    expect(toggle).toHaveBeenCalledTimes(1);
  });

  it('is tried again after it could not be opened, and another part takes its place', async () => {
    const result = await opened();
    await act(() => result.current.onState('failed'));
    await act(() => result.current.watch(first));
    expect(result.current).toMatchObject({ reel: { assetId: first, time: 2 }, state: 'opening' });
    await act(() => result.current.watch('part-3'));
    expect(result.current.reel).toEqual({ assetId: 'part-3', time: 3 });
  });

  it('shares the moment it is at, and nothing before it is open', async () => {
    const result = await opened();
    expect(result.current.opened).toBe(false);
    await act(() => result.current.share());
    expect(result.current.moment).toBeUndefined();
    await act(() => result.current.onOpened(document));
    expect(result.current.opened).toBe(true);
    stands(result, true);
    await act(() => result.current.share());
    expect(result.current.moment).toEqual({ document, positionMs: 18_000 });
    await act(() => result.current.shared());
    expect(result.current.moment).toBeUndefined();
  });

  it('says each time that it was put away, and nothing when another is watched', async () => {
    const result = await opened();
    expect(result.current.putAway).toBe(0);
    await act(() => result.current.onClose());
    expect(result.current).toMatchObject({ reel: undefined, putAway: 1 });
    expect(result.current.opened).toBe(false);
    await act(() => result.current.watch('part-3'));
    expect(result.current.putAway).toBe(1);
    await act(() => result.current.onClose());
    expect(result.current.putAway).toBe(2);
  });
});
