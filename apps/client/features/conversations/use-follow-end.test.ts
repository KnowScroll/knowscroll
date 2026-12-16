import { act, renderHook } from '@testing-library/react-native';
import {
  Platform,
  type HostInstance,
  type LayoutChangeEvent,
  type NativeScrollEvent,
  type NativeSyntheticEvent,
  type ScrollViewInstance,
} from 'react-native';
import { useFollowEnd } from './use-follow-end';

/**
 * While messages glide to their places they are drawn further down than they are, and a browser counts that as more to
 * scroll (`scrollHeight`). Where the chat ends is the height of its content.
 */
describe('the end of a chat in a browser, while its messages glide', () => {
  const list = {
    scrollTop: 0,
    clientHeight: 600,
    scrollHeight: 2180,
    getBoundingClientRect: () => ({ top: 50 }),
    scrollTo: jest.fn(),
  };
  const content = { offsetHeight: 2000 };
  const scroll = {
    getScrollableNode: () => list,
    getInnerViewRef: () => content,
    scrollToEnd: jest.fn(),
  } as unknown as ScrollViewInstance;
  const at = (y: number) =>
    ({
      nativeEvent: {
        contentOffset: { x: 0, y },
        contentSize: { width: 390, height: list.scrollHeight },
        layoutMeasurement: { width: 390, height: list.clientHeight },
      },
    }) as NativeSyntheticEvent<NativeScrollEvent>;
  let web: { restore: () => void };
  beforeEach(() => {
    web = jest.replaceProperty(Platform, 'OS', 'web');
    list.scrollTop = 0;
  });
  afterEach(() => web.restore());

  it('goes to where the content ends, not to where it is drawn', async () => {
    const { result } = await renderHook(() => useFollowEnd('one'));
    result.current.ref.current = scroll;
    result.current.onContentSizeChange();
    expect(list.scrollTop).toBe(1400);
  });

  it('still knows that the person reads the latest', async () => {
    const { result } = await renderHook(() => useFollowEnd('one'));
    result.current.ref.current = scroll;
    await act(() => result.current.onScroll(at(1400)));
    expect(result.current.atEnd()).toBe(true);
    expect(result.current.away).toBe(false);
    await act(() => result.current.onScroll(at(1300)));
    expect(result.current.atEnd()).toBe(false);
    expect(result.current.away).toBe(true);
    result.current.onContentSizeChange();
    expect(list.scrollTop).toBe(0);
  });

  /** A message this far down in the content, as the browser says where it is on the page. */
  const rowAt = (y: number, height = 80) =>
    ({ getBoundingClientRect: () => ({ top: 50 + y - list.scrollTop, height }) }) as unknown as HostInstance;

  it('puts a message in the middle of what the header leaves, and stays there', async () => {
    const { result } = await renderHook(() => useFollowEnd('one'));
    result.current.ref.current = scroll;
    const placed = jest.fn();
    await act(() => result.current.centre(rowAt(700), 100, placed));
    // 500 px are free under the header: 210 above the message and 210 under it.
    expect(list.scrollTop).toBe(390);
    expect(placed).toHaveBeenCalledTimes(1);
    expect(result.current.away).toBe(true);
    result.current.onContentSizeChange();
    expect(list.scrollTop).toBe(390);
  });

  it('starts a message that is too long for the middle under the header', async () => {
    const { result } = await renderHook(() => useFollowEnd('one'));
    result.current.ref.current = scroll;
    await act(() => result.current.centre(rowAt(700, 900), 100, jest.fn()));
    expect(list.scrollTop).toBe(600);
  });

  it('goes back to the newest message, and follows it again', async () => {
    const { result } = await renderHook(() => useFollowEnd('one'));
    result.current.ref.current = scroll;
    await act(() => result.current.centre(rowAt(700), 100, jest.fn()));
    await act(() => result.current.toLatest(true));
    expect(list.scrollTo).toHaveBeenLastCalledWith({ top: 1400, behavior: 'smooth' });
    expect(result.current.away).toBe(false);
    await act(() => result.current.toLatest(false));
    expect(list.scrollTo).toHaveBeenLastCalledWith({ top: 1400, behavior: 'auto' });
    result.current.onContentSizeChange();
    expect(list.scrollTop).toBe(1400);
  });
});

describe('a message in the middle, in the app', () => {
  it('asks where the message is, and goes there', async () => {
    const scrollTo = jest.fn();
    const inner = {};
    const { result } = await renderHook(() => useFollowEnd('one'));
    result.current.ref.current = {
      getInnerViewRef: () => inner,
      scrollToEnd: jest.fn(),
      scrollTo,
    } as unknown as ScrollViewInstance;
    result.current.onLayout({ nativeEvent: { layout: { height: 600 } } } as LayoutChangeEvent);
    result.current.onContentSizeChange(390, 2000);
    const row = {
      measureLayout: (to: unknown, done: (x: number, y: number, width: number, height: number) => void) => {
        expect(to).toBe(inner);
        done(0, 700, 390, 80);
      },
    } as unknown as HostInstance;
    const placed = jest.fn();
    await act(() => result.current.centre(row, 100, placed));
    expect(scrollTo).toHaveBeenLastCalledWith({ y: 390, animated: false });
    expect(placed).toHaveBeenCalledTimes(1);
    expect(result.current.away).toBe(true);
  });
});
