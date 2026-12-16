import { renderHook } from '@testing-library/react-native';
import { Platform, type NativeScrollEvent, type NativeSyntheticEvent, type ScrollViewInstance } from 'react-native';
import { useFollowEnd } from './use-follow-end';

/**
 * While messages glide to their places they are drawn further down than they are, and a browser counts that as more to
 * scroll (`scrollHeight`). Where the chat ends is the height of its content.
 */
describe('the end of a chat in a browser, while its messages glide', () => {
  const list = { scrollTop: 0, clientHeight: 600, scrollHeight: 2180 };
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
    result.current.onScroll(at(1400));
    expect(result.current.atEnd()).toBe(true);
    result.current.onScroll(at(1300));
    expect(result.current.atEnd()).toBe(false);
    result.current.onContentSizeChange();
    expect(list.scrollTop).toBe(0);
  });
});
