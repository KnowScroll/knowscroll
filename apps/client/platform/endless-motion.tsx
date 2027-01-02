import { useEffect, useState, type ReactNode } from 'react';
import { Animated, Easing, type StyleProp, type ViewStyle } from 'react-native';
import type { LoopFrame, LoopMotion, LoopPace } from './loop-motion';

const sine = (t: number): number => Easing.sin(t);

const EASING: Record<LoopPace, (t: number) => number> = {
  slows: (t) => 1 - (1 - t) ** 2,
  sways: Easing.inOut(sine),
};

/** The Animated style of a loop, from one value that runs 0 to 1 and starts over. */
function styleOf(frames: readonly LoopFrame[], progress: Animated.Value) {
  const through = (property: Exclude<keyof LoopFrame, 'at'>) => {
    const points = frames.flatMap(({ at, [property]: value }) => (value === undefined ? [] : [{ at, value }]));
    if (points.length === 0) return undefined;
    return progress.interpolate({
      inputRange: points.map(({ at }) => at),
      outputRange: points.map(({ value }) => value),
    });
  };
  const opacity = through('opacity');
  const translateX = through('translateX');
  const translateY = through('translateY');
  const scale = through('scale');
  const transform = [
    ...(translateX === undefined ? [] : [{ translateX }]),
    ...(translateY === undefined ? [] : [{ translateY }]),
    ...(scale === undefined ? [] : [{ scale }]),
  ];
  return { ...(opacity === undefined ? {} : { opacity }), ...(transform.length === 0 ? {} : { transform }) };
}

/**
 * Moves what it holds in an endless loop. `still` (reduced motion) is a still frame in its own `style`: nothing starts, and
 * a loop that was running stops. Keep `motion` the same object from one drawing to the next: another one starts the loop again.
 */
export function EndlessMotion({
  motion,
  still,
  style,
  testID,
  children,
}: {
  readonly motion: LoopMotion;
  readonly still: boolean;
  readonly style: StyleProp<ViewStyle>;
  readonly testID?: string;
  readonly children?: ReactNode;
}) {
  const [progress] = useState(() => new Animated.Value(0));
  useEffect(() => {
    if (still) {
      progress.setValue(0);
      return undefined;
    }
    const loop = Animated.loop(
      Animated.timing(progress, {
        toValue: 1,
        duration: motion.duration,
        easing: EASING[motion.pace],
        useNativeDriver: true,
      }),
    );
    loop.start();
    return () => loop.stop();
  }, [motion, still, progress]);
  return (
    <Animated.View style={[style, still ? undefined : styleOf(motion.frames, progress)]} testID={testID}>
      {children}
    </Animated.View>
  );
}
