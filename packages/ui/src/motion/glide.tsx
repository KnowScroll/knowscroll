import { useEffect, useRef, type ReactNode } from 'react';
import { StyleSheet, type StyleProp, type ViewStyle } from 'react-native';
import Animated, { useAnimatedStyle, useSharedValue, withTiming } from 'react-native-reanimated';
import type { Spot } from './travel';
import { useTalkMotion } from './use-talk-motion';

export interface GlideProps {
  /** Where it stands on the layer it is drawn on, and how big it is. */
  readonly at: Spot;
  /** Its own look, but not its place, its size or `transform`. */
  readonly style?: StyleProp<ViewStyle>;
  readonly testID?: string | undefined;
  /** Drawn at `at.size`, so it is sharp when it stands still. */
  readonly children: ReactNode;
}

/**
 * One thing that stays itself while its place and its size change: it goes to the new ones in a straight line (Travel's
 * time). Where it stood before it was first drawn does not count. Under reduced motion it is there at once.
 */
export function Glide({ at, style, testID, children }: GlideProps) {
  const { reduced, timing } = useTalkMotion();
  const x = useSharedValue(at.x);
  const y = useSharedValue(at.y);
  const size = useSharedValue(at.size);
  const first = useRef(true);
  useEffect(() => {
    if (first.current) {
      first.current = false;
      return;
    }
    const to = (value: number) => (reduced ? value : withTiming(value, timing('travel')));
    x.set(to(at.x));
    y.set(to(at.y));
    size.set(to(at.size));
  }, [at.size, at.x, at.y, reduced, size, timing, x, y]);
  const pose = useAnimatedStyle(
    () => ({ transform: [{ translateX: x.value }, { translateY: y.value }, { scale: size.value / at.size }] }),
    [at.size],
  );
  return (
    <Animated.View testID={testID} style={[style, styles.glides, { width: at.size, height: at.size }, pose]}>
      {children}
    </Animated.View>
  );
}

const styles = StyleSheet.create({
  glides: { position: 'absolute', left: 0, top: 0, transformOrigin: 'top left' },
});
