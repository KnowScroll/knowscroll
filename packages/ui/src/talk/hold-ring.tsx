import { useEffect } from 'react';
import { StyleSheet, View } from 'react-native';
import Animated, { Easing, ReduceMotion, useAnimatedStyle, useSharedValue, withTiming } from 'react-native-reanimated';
import { talkTiming, universe } from '@knowscroll/design-tokens';
import { FadeIn, useTalkMotion } from '../motion';
import type { Point } from './hold-place';

/** Wide enough to be seen round a fingertip. */
const RING = 64;
const THICK = 4;
/** A tap and the start of a scroll are over before the ring shows. */
const WAIT = 60;

/**
 * The yellow ring that fills round a finger resting on a message, so it is clear that something is about to open. It is
 * full when the menu opens (`talkTiming.hold`). Two halves turn out from behind each other, first the right, then the left.
 */
export function HoldRing({ at }: { readonly at: Point }) {
  const { reduced } = useTalkMotion();
  const filled = useSharedValue(reduced ? 1 : 0);
  useEffect(() => {
    if (reduced) return;
    filled.value = withTiming(1, {
      duration: talkTiming.hold - WAIT,
      easing: Easing.linear,
      reduceMotion: ReduceMotion.Never,
    });
  }, [filled, reduced]);
  const first = useAnimatedStyle(() => ({ transform: [{ rotate: `${Math.min(1, filled.value * 2) * 180}deg` }] }));
  const second = useAnimatedStyle(() => ({
    transform: [{ rotate: `${Math.max(0, filled.value * 2 - 1) * 180}deg` }],
  }));
  return (
    <View
      aria-hidden
      accessibilityElementsHidden
      importantForAccessibility="no-hide-descendants"
      pointerEvents="none"
      testID="hold-ring"
      style={[styles.ring, { left: at.x - RING / 2, top: at.y - RING / 2 }]}
    >
      <FadeIn delay={WAIT} style={styles.whole}>
        <View style={[styles.window, styles.right]}>
          <Animated.View testID="hold-ring-first" style={[styles.turning, styles.fromRight, first]}>
            <View style={[styles.window, styles.left]}>
              <View style={styles.circle} />
            </View>
          </Animated.View>
        </View>
        <View style={[styles.window, styles.left]}>
          <Animated.View testID="hold-ring-second" style={[styles.turning, second]}>
            <View style={[styles.window, styles.right]}>
              <View style={[styles.circle, styles.fromRight]} />
            </View>
          </Animated.View>
        </View>
      </FadeIn>
    </View>
  );
}

const styles = StyleSheet.create({
  ring: { position: 'absolute', width: RING, height: RING, zIndex: 2 },
  whole: { width: RING, height: RING },
  /** One half of the ring can be seen through each. */
  window: { position: 'absolute', top: 0, width: RING / 2, height: RING, overflow: 'hidden' },
  left: { left: 0 },
  right: { right: 0 },
  turning: { position: 'absolute', top: 0, left: 0, width: RING, height: RING },
  /** Puts a whole ring back in line with the middle inside the right half. */
  fromRight: { left: -RING / 2 },
  circle: { width: RING, height: RING, borderRadius: RING / 2, borderWidth: THICK, borderColor: universe.focus },
});
