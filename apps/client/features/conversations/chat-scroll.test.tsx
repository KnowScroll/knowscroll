import { fireEvent, render, screen } from '@testing-library/react-native';
import { ScrollView, Text } from 'react-native';
import { DisplayProvider } from '@knowscroll/ui';
import { ChatScroll } from './chat-scroll';
import { useFollowEnd } from './use-follow-end';

const { scrollToEnd } = (ScrollView as unknown as { prototype: { scrollToEnd: jest.Mock } }).prototype;

function Chat() {
  const end = useFollowEnd('one');
  return (
    <ChatScroll
      end={end}
      newest="1"
      older={{ more: false, loading: false, load: jest.fn() }}
      offline={false}
      testID="chat"
    >
      <Text>hello</Text>
    </ChatScroll>
  );
}
const scrolledTo = (y: number) => ({
  nativeEvent: { contentOffset: { y }, contentSize: { height: 2000 }, layoutMeasurement: { height: 600 } },
});
/** The reply bar, a longer message or a phone's keyboard takes some of the list's height. */
const lower = () => fireEvent(screen.getByTestId('chat'), 'layout', { nativeEvent: { layout: { height: 520 } } });

describe('the window of a chat', () => {
  beforeEach(async () => {
    await render(
      <DisplayProvider value={{ width: 390, textScale: 1, reducedMotion: true }}>
        <Chat />
      </DisplayProvider>,
    );
    scrollToEnd.mockClear();
  });

  it('keeps the newest message in view when it gets lower', async () => {
    await fireEvent.scroll(screen.getByTestId('chat'), scrolledTo(1400));
    await lower();
    expect(scrollToEnd).toHaveBeenCalledTimes(1);
  });

  it('leaves somebody who reads further up where they are', async () => {
    await fireEvent.scroll(screen.getByTestId('chat'), scrolledTo(300));
    await lower();
    expect(scrollToEnd).not.toHaveBeenCalled();
  });
});
