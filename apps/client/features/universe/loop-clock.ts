import { useEffect, useState } from 'react';
import { Animated, Platform } from 'react-native';
import type { Keyframes } from './empty-sky/spark-drift';

/** A clock counts evenly: the keyframes shape what it drives. */
const linearly = (turn: number): number => turn;
/** A native animation runs on the UI thread; the web has none, and says so loudly if asked. */
const NATIVE = Platform.OS !== 'web';

/**
 * A clock that counts 0 to 1 once every `period` ms while `running`, and none otherwise; one clock drives every mark
 * that reads it.
 */
export function useClock(period: number, running: boolean): Animated.Value | null {
  const [clock] = useState(() => new Animated.Value(0));
  useEffect(() => {
    if (!running) return;
    const loop = Animated.loop(
      Animated.timing(clock, { toValue: 1, duration: period, easing: linearly, useNativeDriver: NATIVE }),
    );
    loop.start();
    return () => {
      loop.stop();
      clock.setValue(0);
    };
  }, [clock, period, running]);
  return running ? clock : null;
}

/** What a light does with the clock: follows its keyframes, or stands at `still` when there is no clock. */
export const follow = (
  clock: Animated.Value | null,
  frames: Keyframes,
  still: number,
): Animated.AnimatedInterpolation<number> | number =>
  clock === null
    ? still
    : clock.interpolate({ inputRange: [...frames.inputRange], outputRange: [...frames.outputRange] });
