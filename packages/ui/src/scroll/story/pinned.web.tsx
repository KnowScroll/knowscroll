import type { ReactNode } from 'react';
import { View, type Animated, type StyleProp, type ViewStyle } from 'react-native';
import { webStyle } from '../../display/web-only';

/** Web: a part of the page that stays at `at` pixels from the top of the screen until its own room ends. The browser holds it. */
export function Pinned({
  at,
  style,
  children,
}: {
  readonly at: number;
  /** Where it would be without being held, and how far it can be held; native needs both. */
  readonly from: number;
  readonly travel: number;
  readonly scrolled: Animated.Value;
  readonly style?: StyleProp<ViewStyle>;
  readonly children: ReactNode;
}) {
  const sticky = webStyle({ position: 'sticky', top: at });
  return (
    <View pointerEvents="box-none" style={[style, sticky]}>
      {children}
    </View>
  );
}
