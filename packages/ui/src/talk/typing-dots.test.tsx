import { act, screen } from '@testing-library/react-native';
import { getAnimatedStyle } from 'react-native-reanimated';
import { renderOn } from '../test-support/render';
import { TypingDots } from './typing-dots';

const dots = () => screen.getAllByTestId('typing-dot', { includeHiddenElements: true });
/** The library types this helper for the web, where it does nothing; on native it reads the style of the last frame. */
const styleNow = getAnimatedStyle as unknown as (piece: unknown) => { transform: readonly [{ translateY: number }] };
/** How far each dot is from its place now: below 0 is up. Adding 0 turns -0 into 0. */
const heights = () => dots().map((dot) => Math.round(styleNow(dot).transform[0].translateY) + 0);

describe('the dots while a friend writes', () => {
  beforeEach(() => jest.useFakeTimers());
  afterEach(() => jest.useRealTimers());

  it('are words for a screen reader, which reads a change of words in a live place, and a picture for the eye', async () => {
    await renderOn(<TypingDots label="Ravi Menon is typing" testID="dots" />);
    expect(screen.getByText('Ravi Menon is typing')).toBeOnTheScreen();
    expect(dots()).toHaveLength(3);
    expect(screen.queryAllByTestId('typing-dot')).toHaveLength(0);
  });

  it('rise one after another, and hold still for a person who wants less motion', async () => {
    const { unmount } = await renderOn(<TypingDots label="Ravi Menon is typing" />, { reducedMotion: false });
    await act(() => jest.advanceTimersByTime(200));
    const [first, second, third] = heights();
    expect(first).toBeLessThan(second!);
    expect(third).toBe(0);
    await unmount();
    await renderOn(<TypingDots label="Ravi Menon is typing" />);
    await act(() => jest.advanceTimersByTime(200));
    expect(heights()).toEqual([0, 0, 0]);
  });
});
