import { useImperativeHandle, type ReactNode, type Ref } from 'react';
import type { StyleProp, ViewStyle } from 'react-native';
import Animated, { useAnimatedStyle, useSharedValue, withTiming } from 'react-native-reanimated';
import { useTalkMotion } from './use-talk-motion';

export interface RiseHandle {
  /** The chat just grew by this much at its end (below 0: it got shorter): draw it where it was, then let it glide. */
  readonly makeRoom: (distance: number) => void;
}

export interface RiseProps {
  readonly ref?: Ref<RiseHandle>;
  readonly style?: StyleProp<ViewStyle>;
  readonly testID?: string | undefined;
  readonly children: ReactNode;
}

/**
 * The messages of a chat. When one is added the list jumps to its end at once, as it must for a person who reads the
 * latest; `makeRoom` draws it as far down as it jumped and glides the difference away, so the others seem to make room.
 * Under reduced motion it only jumps.
 */
export function Rise({ ref, style, testID, children }: RiseProps) {
  const { reduced, timing } = useTalkMotion();
  const down = useSharedValue(0);
  useImperativeHandle(
    ref,
    () => ({
      makeRoom: (distance) => {
        if (reduced) return;
        down.value += distance;
        down.value = withTiming(0, timing('slide'));
      },
    }),
    [down, reduced, timing],
  );
  const pose = useAnimatedStyle(() => ({ transform: [{ translateY: down.value }] }));
  return (
    <Animated.View testID={testID} style={[style, pose]}>
      {children}
    </Animated.View>
  );
}
