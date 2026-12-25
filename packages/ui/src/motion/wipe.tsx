import { useEffect } from 'react';
import { StyleSheet } from 'react-native';
import Animated, { useAnimatedStyle, useSharedValue, withTiming } from 'react-native-reanimated';
import { useTalkMotion } from './use-talk-motion';

/** A colour that covers what it lies on, from left to right. Under reduced motion it fades in. */
export function Wipe({
  color,
  arrives = true,
  testID,
}: {
  readonly color: string;
  /** False when it was there already: it lies there at once. */
  readonly arrives?: boolean;
  readonly testID?: string | undefined;
}) {
  const { reduced, timing } = useTalkMotion();
  const far = useSharedValue(arrives ? 0 : 1);
  useEffect(() => {
    far.set(withTiming(1, timing('travel')));
  }, [far, timing]);
  const pose = useAnimatedStyle(
    () => (reduced ? { opacity: far.get(), width: '100%' } : { opacity: 1, width: `${far.get() * 100}%` }),
    [reduced],
  );
  return <Animated.View aria-hidden testID={testID} style={[styles.over, { backgroundColor: color }, pose]} />;
}

const styles = StyleSheet.create({ over: { position: 'absolute', left: 0, top: 0, bottom: 0 } });
