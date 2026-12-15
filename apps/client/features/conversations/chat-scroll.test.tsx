import { fireEvent, render, screen } from '@testing-library/react-native';
import { ScrollView, StyleSheet, Text, type ViewStyle } from 'react-native';
import { DisplayProvider } from '@knowscroll/ui';
import { ChatScroll } from './chat-scroll';
import { Composer } from './composer';
import { useFollowEnd } from './use-follow-end';

const { scrollToEnd } = (ScrollView as unknown as { prototype: { scrollToEnd: jest.Mock } }).prototype;

function Chat({ under }: { readonly under?: number }) {
  const end = useFollowEnd('one');
  return (
    <ChatScroll
      end={end}
      newest="1"
      older={{ more: false, loading: false, load: jest.fn() }}
      offline
      under={under}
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

describe('a chat under a see-through header', () => {
  const draw = (under?: number) =>
    render(
      <DisplayProvider value={{ width: 390, textScale: 1, reducedMotion: true }}>
        <Chat under={under} />
      </DisplayProvider>,
    );
  /** Where the first message and the note about the connection start. */
  const tops = () => ({
    words: (StyleSheet.flatten(screen.getByTestId('chat').props['contentContainerStyle']) as ViewStyle).paddingTop,
    note: (StyleSheet.flatten(screen.getByTestId('connection-place').props['style']) as ViewStyle).top,
  });

  it('starts its messages and the note about the connection below the header', async () => {
    await draw();
    const plain = tops();
    await screen.unmount();
    await draw(110);
    expect(tops()).toEqual({ words: 110, note: 110 });
    expect(plain).toEqual({ words: 16, note: 10 });
  });
});

it('keeps a chat further from the sides of its column on a desktop, and the box under it too', async () => {
  const sides = async (width: number) => {
    const view = await render(
      <DisplayProvider value={{ width, textScale: 1, reducedMotion: true }}>
        <Chat />
        <Composer name="Ravi" value="" onChange={jest.fn()} onSend={jest.fn()} />
      </DisplayProvider>,
    );
    const chat = screen.getByTestId('chat') as unknown as { props: { contentContainerStyle: ViewStyle } };
    const found = [
      StyleSheet.flatten(chat.props.contentContainerStyle).paddingHorizontal,
      StyleSheet.flatten(screen.getByTestId('composer').props.style as ViewStyle).paddingHorizontal,
    ];
    await view.unmount();
    return found;
  };
  expect(await sides(390)).toEqual([20, 12]);
  expect(await sides(1440)).toEqual([40, 32]);
});
