import type { ReactNode } from 'react';
import { Animated, type StyleProp, type ViewStyle } from 'react-native';

/** Native: a part of the page that stays at `at` pixels from the top of the screen until its own room ends, moved by the thread that scrolls. */
export function Pinned({
  at,
  from,
  travel,
  scrolled,
  style,
  children,
}: {
  readonly at: number;
  /** Where in the page it would be without being held, and how far it can be held. */
  readonly from: number;
  readonly travel: number;
  readonly scrolled: Animated.Value;
  readonly style?: StyleProp<ViewStyle>;
  readonly children: ReactNode;
}) {
  const start = from - at;
  const translateY =
    travel <= 0
      ? 0
      : scrolled.interpolate({
          inputRange: [start, start + travel],
          outputRange: [0, travel],
          extrapolate: 'clamp',
        });
  return (
    <Animated.View pointerEvents="box-none" style={[style, { transform: [{ translateY }] }]}>
      {children}
    </Animated.View>
  );
}
