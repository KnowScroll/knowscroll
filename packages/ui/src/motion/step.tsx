import type { ReactNode } from 'react';
import type { StyleProp, ViewStyle } from 'react-native';
import Animated, { Easing, LinearTransition, ReduceMotion } from 'react-native-reanimated';
import { talkMotion } from '@knowscroll/design-tokens';
import { useTalkMotion } from './use-talk-motion';

const { duration, easing } = talkMotion.slide;
const step = LinearTransition.duration(duration)
  .easing(Easing.bezier(...easing))
  .reduceMotion(ReduceMotion.Never);

/**
 * One of several things in a column that can change places: it glides to its new place instead of jumping there. Under
 * reduced motion it is there at once.
 */
export function Step({ style, children }: { readonly style?: StyleProp<ViewStyle>; readonly children: ReactNode }) {
  const { reduced } = useTalkMotion();
  return (
    <Animated.View style={style} {...(reduced ? {} : { layout: step })}>
      {children}
    </Animated.View>
  );
}
