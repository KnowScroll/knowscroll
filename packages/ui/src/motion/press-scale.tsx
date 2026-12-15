import {
  Pressable,
  type GestureResponderEvent,
  type PressableProps,
  type StyleProp,
  type ViewStyle,
} from 'react-native';
import Animated, { useAnimatedStyle, useSharedValue, withTiming } from 'react-native-reanimated';
import { pressScale } from '@knowscroll/design-tokens';
import { ownOpacity } from './own-opacity';
import { useTalkMotion } from './use-talk-motion';

const AnimatedPressable = Animated.createAnimatedComponent(Pressable);

/** How much a control dims under a finger when it may not change size. */
const reducedDim = 0.3;

export interface PressScaleProps extends Omit<PressableProps, 'style'> {
  /** A whole row: it is wide, so it shrinks less. */
  readonly row?: boolean | undefined;
  /** Its own look, but not `transform`: the press sets that. */
  readonly style?: StyleProp<ViewStyle>;
}

/**
 * A `Pressable` that shrinks under the finger and comes back (Press). Under reduced motion it dims instead. Role,
 * name, focus and everything else are the caller's, exactly as on a `Pressable`.
 */
export function PressScale({ row = false, style, onPressIn, onPressOut, ...pressable }: PressScaleProps) {
  const { reduced, timing } = useTalkMotion();
  const pressed = useSharedValue(0);
  const shrink = reduced ? 0 : 1 - (row ? pressScale.row : pressScale.control);
  const dim = reduced ? reducedDim : 0;
  const opacity = ownOpacity(style);
  const pose = useAnimatedStyle(
    () => ({ opacity: opacity * (1 - dim * pressed.value), transform: [{ scale: 1 - shrink * pressed.value }] }),
    [dim, opacity, shrink],
  );
  const to = (value: 0 | 1, tell: PressableProps['onPressIn']) => (event: GestureResponderEvent) => {
    pressed.value = withTiming(value, timing('press'));
    tell?.(event);
  };
  return (
    <AnimatedPressable
      {...pressable}
      onPressIn={to(1, onPressIn)}
      onPressOut={to(0, onPressOut)}
      style={[style, pose]}
    />
  );
}
