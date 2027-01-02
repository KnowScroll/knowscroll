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
  };
  const content = { offsetHeight: 2000 };
  const scroll = {
    getScrollableNode: () => list,
    getInnerViewRef: () => content,
    scrollToEnd: jest.fn(),
    scrollTo: jest.fn(),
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
    content.offsetHeight = 2000;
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

  /** The chat is at its end, and the browser has said so. */
  const atTheEnd = async () => {
    const { result } = await renderHook(() => useFollowEnd('one'));
    result.current.ref.current = scroll;
    await act(() => result.current.onContentSizeChange());
    await act(() => result.current.onScroll(at(1400)));
    return result;
  };

  // React Native Web says where the list is once more, 100 ms after it last moved, and measures the content then.
  it.each([
    ['in the same place', 1400],
    ['further down, where the browser moved it to keep the view', 1500],
  ])('follows content that grew before a late scroll event says the list is %s', async (_where, y) => {
    const result = await atTheEnd();
    content.offsetHeight = 2350;
    await act(() => result.current.onScroll(at(y)));
    expect(result.current.atEnd()).toBe(true);
    expect(result.current.away).toBe(false);
    await act(() => result.current.onContentSizeChange());
    expect(list.scrollTop).toBe(1750);
  });

  it('leaves a person alone who goes up at the moment the content grows', async () => {
    const result = await atTheEnd();
    content.offsetHeight = 2080;
    await act(() => result.current.onScroll(at(1380)));
    expect(result.current.atEnd()).toBe(false);
    list.scrollTop = 1380;
    await act(() => result.current.onContentSizeChange());
    expect(list.scrollTop).toBe(1380);
  });

  it('leaves a person alone who goes up before the browser has said that the list went to its end', async () => {
    const result = await atTheEnd();
    content.offsetHeight = 2350;
    await act(() => result.current.onContentSizeChange());
    await act(() => result.current.onScroll(at(1600)));
    expect(result.current.atEnd()).toBe(false);
  });

  it('leaves a person where they stop the glide back to the newest message', async () => {
    const result = await atTheEnd();
    content.offsetHeight = 2350;
    await act(() => result.current.onScroll(at(400)));
    await act(() => result.current.toLatest(true));
    // A message comes while it glides; then the finger that stops it, and the browser says so once more.
    content.offsetHeight = 2430;
    for (const y of [650, 900, 900]) await act(() => result.current.onScroll(at(y)));
    expect(result.current.away).toBe(true);
    list.scrollTop = 900;
    content.offsetHeight = 2510;
    await act(() => result.current.onScroll(at(900)));
    await act(() => result.current.onContentSizeChange());
    expect(list.scrollTop).toBe(900);
  });

  it('follows again once the glide back to the newest message has arrived', async () => {
    const result = await atTheEnd();
    await act(() => result.current.onScroll(at(400)));
    await act(() => result.current.toLatest(true));
    for (const y of [650, 1400]) await act(() => result.current.onScroll(at(y)));
    content.offsetHeight = 2350;
    await act(() => result.current.onScroll(at(1400)));
    await act(() => result.current.onContentSizeChange());
    expect(list.scrollTop).toBe(1750);
  });

  /** A message this far down in the content, as the browser says where it is on the page. */
  const rowAt = (y: number, height = 80) =>
    ({ getBoundingClientRect: () => ({ top: 50 + y - list.scrollTop, height }) }) as unknown as HostInstance;

  it('follows content that grew late in a chat that fits from its first unread message, and so opened at its end', async () => {
    const result = await atTheEnd();
    await act(() => result.current.openAt(rowAt(1900), 0));
    content.offsetHeight = 2350;
    await act(() => result.current.onScroll(at(1400)));
    await act(() => result.current.onContentSizeChange());
    expect(list.scrollTop).toBe(1750);
  });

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
    expect(scroll.scrollTo).toHaveBeenLastCalledWith({ y: 1400, animated: true });
    expect(result.current.away).toBe(false);
    await act(() => result.current.toLatest(false));
    expect(scroll.scrollTo).toHaveBeenLastCalledWith({ y: 1400, animated: false });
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

  const setup = async () => {
    const scroll = { getInnerViewRef: () => ({}), scrollToEnd: jest.fn(), scrollTo: jest.fn() };
    const { result } = await renderHook(() => useFollowEnd('one'));
    result.current.ref.current = scroll as unknown as ScrollViewInstance;
    scroll.scrollToEnd.mockClear();
    return { scroll, result };
  };

  it('waits until the app has said how high the chat is, when the message is there before that', async () => {
    const { scroll, result } = await setup();
    const row = {
      measureLayout: (_to: unknown, done: (x: number, y: number, width: number, height: number) => void) =>
        done(0, 700, 390, 80),
    } as unknown as HostInstance;
    const placed = jest.fn();
    await act(() => result.current.centre(row, 100, placed));
    expect(placed).not.toHaveBeenCalled();
    await act(() => result.current.onLayout({ nativeEvent: { layout: { height: 600 } } } as LayoutChangeEvent));
    await act(() => result.current.onContentSizeChange(390, 2000));
    expect(scroll.scrollTo).toHaveBeenCalledWith({ y: 390, animated: false });
    expect(scroll.scrollToEnd).not.toHaveBeenCalled();
    expect(placed).toHaveBeenCalledTimes(1);
    expect(result.current.away).toBe(true);
    await act(() => result.current.onContentSizeChange(390, 2100));
    expect(placed).toHaveBeenCalledTimes(1);
  });

  const at = (y: number, height: number) =>
    ({
      nativeEvent: {
        contentOffset: { x: 0, y },
        contentSize: { width: 390, height },
        layoutMeasurement: { width: 390, height: 600 },
      },
    }) as NativeSyntheticEvent<NativeScrollEvent>;
  /** The chat is 2000 high and at its end, and the app has been told so. */
  const atTheEnd = async () => {
    const { scroll, result } = await setup();
    await act(() => result.current.onLayout({ nativeEvent: { layout: { height: 600 } } } as LayoutChangeEvent));
    await act(() => result.current.onContentSizeChange(390, 2000));
    await act(() => result.current.onScroll(at(1400, 2000)));
    scroll.scrollToEnd.mockClear();
    return { scroll, result };
  };

  it('leaves a person alone who goes up, also where the phone did not say that the list went to its end', async () => {
    const { scroll, result } = await atTheEnd();
    await act(() => result.current.onContentSizeChange(390, 2350));
    // Android leaves out what comes within 100 ms of the last scroll event: nothing said 1750.
    await act(() => result.current.onScroll(at(1600, 2350)));
    await act(() => result.current.onContentSizeChange(390, 2430));
    expect(result.current.away).toBe(true);
    expect(scroll.scrollToEnd).toHaveBeenCalledTimes(1);
  });

  it('leaves a person alone who goes up after the phone told of the list’s place late', async () => {
    const { scroll, result } = await atTheEnd();
    await act(() => result.current.onContentSizeChange(390, 2350));
    // From before the chat grew. What Android says next is where the person is.
    await act(() => result.current.onScroll(at(1400, 2000)));
    await act(() => result.current.onScroll(at(1600, 2350)));
    await act(() => result.current.onContentSizeChange(390, 2430));
    expect(result.current.away).toBe(true);
    expect(scroll.scrollToEnd).toHaveBeenCalledTimes(1);
  });

  it('stays on the first unread message when the chat grew before it opened there', async () => {
    const { scroll, result } = await atTheEnd();
    const unread = {
      measureLayout: (_to: unknown, done: (x: number, y: number) => void) => done(0, 1500),
    } as unknown as HostInstance;
    await act(() => result.current.openAt(unread, 0));
    expect(scroll.scrollTo).toHaveBeenLastCalledWith({ y: 1500, animated: false });
    await act(() => result.current.onScroll(at(1500, 2350)));
    await act(() => result.current.onContentSizeChange(390, 2350));
    expect(result.current.away).toBe(true);
    expect(scroll.scrollToEnd).not.toHaveBeenCalled();
  });

  it('follows the newest message when the app can’t say where the other one is', async () => {
    const { scroll, result } = await setup();
    const row = {
      measureLayout: (_to: unknown, _done: unknown, fail: () => void) => fail(),
    } as unknown as HostInstance;
    await act(() => result.current.centre(row, 100, jest.fn()));
    expect(result.current.away).toBe(false);
    await act(() => result.current.onContentSizeChange(390, 2000));
    expect(scroll.scrollToEnd).toHaveBeenCalled();
  });
});
