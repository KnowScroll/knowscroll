import { act, type ReactNode } from 'react';
import { Text } from 'react-native';
import { DisplayProvider } from '@knowscroll/ui';
import { ChatScroll } from '../features/conversations/chat-scroll';
import { useFollowEnd, type FollowEnd } from '../features/conversations/use-follow-end';

// ReactDOM is already an app dependency. This narrow test-only facade avoids adding a types dependency.
const { createRoot } = jest.requireActual<{
  createRoot: (container: HTMLElement) => { render: (children: ReactNode) => void; unmount: () => void };
}>('react-dom/client');
// The UI barrel loads the SVG adapter, whose numeric asset lookup is absent in web Jest. This test draws no image.
jest.mock('@react-native/assets-registry/registry', () => ({ getAssetByID: () => undefined }), { virtual: true });
// It loads the way to the server, which needs streams that jsdom has not. No message is being sent here.
jest.mock('../features/conversations/message-views', () => ({ ConnectionPill: () => null }));
(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

/** The real list of React Native Web: what it tells of a scroll, and when, decides what the chat can know. */
describe('a chat in a browser', () => {
  let end: FollowEnd;
  function Chat() {
    end = useFollowEnd('one');
    return (
      <ChatScroll
        end={end}
        newest="1"
        older={{ more: false, loading: false, load: () => undefined }}
        offline={false}
        testID="chat"
      >
        <Text>hello</Text>
      </ChatScroll>
    );
  }
  let root: ReturnType<typeof createRoot>;
  let list: HTMLElement;
  const contentIs = (height: number) =>
    Object.defineProperty(list.firstElementChild, 'offsetHeight', { configurable: true, value: height });
  const scrollsTo = (y: number) =>
    act(() => {
      list.scrollTop = y;
      list.dispatchEvent(new Event('scroll'));
    });

  beforeEach(() => {
    jest.useFakeTimers();
    // jsdom lays nothing out: the test says itself when the content has another height.
    globalThis.ResizeObserver = class {
      observe = () => undefined;
      unobserve = () => undefined;
      disconnect = () => undefined;
    };
    const container = document.createElement('div');
    document.body.append(container);
    root = createRoot(container);
    act(() =>
      root.render(
        <DisplayProvider value={{ width: 390, textScale: 1, reducedMotion: true }}>
          <Chat />
        </DisplayProvider>,
      ),
    );
    list = container.querySelector<HTMLElement>('[data-testid="chat"]')!;
    Object.defineProperties(list, { clientHeight: { value: 600 }, offsetHeight: { value: 600 } });
    contentIs(2000);
    act(() => end.onContentSizeChange());
    expect(list.scrollTop).toBe(1400);
  });
  afterEach(() => {
    act(() => root.unmount());
    jest.useRealTimers();
  });

  it('leaves a person alone who went up just before the messages above them grew', () => {
    scrollsTo(1350);
    act(() => jest.advanceTimersByTime(70));
    scrollsTo(1150);
    act(() => jest.advanceTimersByTime(90));
    // The browser keeps what they read in view. It says so in its next picture, and the list tells of it before that.
    contentIs(2350);
    list.scrollTop = 1500;
    act(() => jest.advanceTimersByTime(10));
    act(() => end.onContentSizeChange());
    expect(end.atEnd()).toBe(false);
    expect(list.scrollTop).toBe(1500);
  });

  it('follows content that grew after the list went to its end, before the list tells of that once more', () => {
    scrollsTo(1400);
    act(() => jest.advanceTimersByTime(90));
    contentIs(2350);
    act(() => jest.advanceTimersByTime(10));
    act(() => end.onContentSizeChange());
    expect(list.scrollTop).toBe(1750);
  });
});
