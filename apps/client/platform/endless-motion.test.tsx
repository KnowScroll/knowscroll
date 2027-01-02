import { Animated, StyleSheet } from 'react-native';
import { render, screen } from '@testing-library/react-native';
import { EndlessMotion } from './endless-motion';
import type { LoopMotion, LoopPace } from './loop-motion';

const motion: LoopMotion = {
  duration: 6000,
  pace: 'sways',
  frames: [
    { at: 0, opacity: 0, translateY: 8 },
    { at: 0.2, opacity: 1 },
    { at: 1, opacity: 0, translateY: -8 },
  ],
};
const drawn = (still: boolean) => (
  <EndlessMotion motion={motion} still={still} style={{ opacity: 0.5 }} testID="moved" />
);

describe('an endless motion on a phone', () => {
  const loop = { start: jest.fn(), stop: jest.fn(), reset: jest.fn() };
  let timing: jest.SpyInstance<Animated.CompositeAnimation, Parameters<typeof Animated.timing>>;

  beforeEach(() => {
    jest.clearAllMocks();
    timing = jest.spyOn(Animated, 'timing');
    jest.spyOn(Animated, 'loop').mockReturnValue(loop);
  });
  afterEach(() => jest.restoreAllMocks());

  it('runs on the native driver, and ends when it leaves the screen', async () => {
    const { unmount } = await render(drawn(false));
    expect(timing).toHaveBeenCalledWith(
      expect.any(Animated.Value),
      expect.objectContaining({ toValue: 1, duration: 6000, useNativeDriver: true }),
    );
    expect(loop.start).toHaveBeenCalledTimes(1);
    expect(screen.getByTestId('moved')).toHaveStyle({ opacity: 0, transform: [{ translateY: 8 }] });
    await unmount();
    expect(loop.stop).toHaveBeenCalledTimes(1);
  });

  it.each<[LoopPace, number[]]>([
    ['slows', [0, 0.4375, 0.75, 0.9375, 1]],
    ['sways', [0, 0.1464, 0.5, 0.8536, 1]],
  ])('%s along its curve', async (pace, curve) => {
    await render(<EndlessMotion motion={{ ...motion, pace }} still={false} style={undefined} />);
    const easing = timing.mock.calls[0]?.[1].easing;
    expect([0, 0.25, 0.5, 0.75, 1].map((t) => Number(easing?.(t).toFixed(4)))).toEqual(curve);
  });

  it('has no transform when only the opacity changes, as an empty one is not nothing', async () => {
    const fades = {
      ...motion,
      frames: [
        { at: 0, opacity: 1 },
        { at: 1, opacity: 0 },
      ],
    };
    await render(<EndlessMotion motion={fades} still={false} style={undefined} testID="moved" />);
    expect(StyleSheet.flatten(screen.getByTestId('moved').props.style as object)).toEqual({ opacity: 1 });
  });

  it('stands still in its own style under reduced motion, also when that is switched on later', async () => {
    const { rerender } = await render(drawn(false));
    await rerender(drawn(true));
    expect(loop.stop).toHaveBeenCalledTimes(1);
    expect(loop.start).toHaveBeenCalledTimes(1);
    expect(screen.getByTestId('moved')).toHaveStyle({ opacity: 0.5 });
  });
});
