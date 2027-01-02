import { fireEvent, render, screen } from '@testing-library/react-native';
import { readScroll } from '@knowscroll/scroll-model';
import manchester from '@knowscroll/scroll-model/fixtures/manchester.json';
import { Text } from 'react-native';
import { DisplayProvider } from '../display/display';
import { StoryReader } from '../scroll/story/story-reader';
import type { StoryReaderProps } from '../scroll/story/story-reader.types';

/** The reader as a phone draws it: React Native views, and the picture as one SVG. A test file mocks `story/stage/load-stage` by itself. */
const read = readScroll(manchester);
if (read.kind === 'invalid') throw new Error('the test story is not a Scroll');
export const sampleScroll = read.scroll;

export const phoneOf = (height: number) => ({ nativeEvent: { layout: { x: 0, y: 0, width: 360, height } } });

export const scrolledTo = (y: number) => ({
  nativeEvent: {
    contentOffset: { x: 0, y },
    contentSize: { width: 360, height: 99_999 },
    layoutMeasurement: { width: 360, height: 692 },
  },
});

export function readerWith(more: Partial<StoryReaderProps> = {}, reducedMotion = true) {
  return (
    <DisplayProvider value={{ reducedMotion, textScale: 1 }}>
      <StoryReader
        scroll={sampleScroll}
        foot="3 min"
        paused={false}
        commands={{}}
        top={<Text>the top row</Text>}
        actions={<Text>the actions</Text>}
        keepControls={false}
        insets={{ top: 24, bottom: 16 }}
        {...more}
      />
    </DisplayProvider>
  );
}

export async function showReader(more: Partial<StoryReaderProps> = {}, reducedMotion = true) {
  await render(readerWith(more, reducedMotion));
  await fireEvent(screen.getByTestId('story-reader'), 'layout', phoneOf(692));
}
