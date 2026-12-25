import type { Ref } from 'react';
import { Pressable, type HostInstance, type PressableProps, type StyleProp, type ViewStyle } from 'react-native';
import Animated, { useAnimatedStyle, useSharedValue, withTiming } from 'react-native-reanimated';
import { pressScale } from '@knowscroll/design-tokens';
import { ownOpacity } from './own-opacity';
import { useTalkMotion } from './use-talk-motion';

const AnimatedPressable = Animated.createAnimatedComponent(Pressable);

/** How much a control dims under a finger when it may not change size. */
const reducedDim = 0.3;

export interface PressScaleProps extends Omit<PressableProps, 'style'> {
  readonly ref?: Ref<HostInstance> | undefined;
  /** A whole row: it is wide, so it shrinks less. */
  readonly row?: boolean | undefined;
  /** Its own look, but not `transform`: the press sets that. */
  readonly style?: StyleProp<ViewStyle>;
}

/**
 * The same press for something that is not the `Pressable` itself: put `onPressIn` and `onPressOut` on the control and
 * `pose` on the piece that shrinks.
 */
export function usePress({ row = false, opacity = 1 }: { readonly row?: boolean; readonly opacity?: number } = {}) {
  const { reduced, timing } = useTalkMotion();
  const pressed = useSharedValue(0);
  const shrink = reduced ? 0 : 1 - (row ? pressScale.row : pressScale.control);
  const dim = reduced ? reducedDim : 0;
  const pose = useAnimatedStyle(
    () => ({ opacity: opacity * (1 - dim * pressed.value), transform: [{ scale: 1 - shrink * pressed.value }] }),
    [dim, opacity, shrink],
  );
  const to = (value: 0 | 1) => () => {
    pressed.value = withTiming(value, timing('press'));
  };
  return { pose, onPressIn: to(1), onPressOut: to(0) };
}

/**
 * A `Pressable` that shrinks under the finger and comes back (Press). Under reduced motion it dims instead. Role,
 * name, focus and everything else are the caller's, exactly as on a `Pressable`.
 */
export function PressScale({ row = false, style, onPressIn, onPressOut, ...pressable }: PressScaleProps) {
  const press = usePress({ row, opacity: ownOpacity(style) });
  return (
    <AnimatedPressable
      {...pressable}
      onPressIn={(event) => {
        press.onPressIn();
        onPressIn?.(event);
      }}
      onPressOut={(event) => {
        press.onPressOut();
        onPressOut?.(event);
      }}
      style={[style, press.pose]}
    />
  );
}
