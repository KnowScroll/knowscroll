import { useEffect, useEffectEvent, useState, type ReactNode } from 'react';
import { StyleSheet, View } from 'react-native';
import Animated, { cancelAnimation, useAnimatedStyle, useSharedValue, withTiming } from 'react-native-reanimated';
import { scheduleOnRN } from 'react-native-worklets';
import { useTalkMotion } from './use-talk-motion';

export interface SideColumnProps {
  readonly show: boolean;
  /** How wide it is, in px. What is in it keeps this width while the column opens and closes. */
  readonly width: number;
  readonly testID?: string | undefined;
  readonly children: ReactNode;
}

/** A column gives its room back in this many ms. */
const LEAVES_IN = 300;

/**
 * A column at the left of a page that can be put away. It slides out at the side and gives its room back bit by bit, so what
 * stands beside it grows and never jumps, and then it is gone: nothing in it can be reached. Under reduced motion it only
 * fades: its room is there before it comes, and goes once it has gone.
 */
export function SideColumn({ show, ...props }: SideColumnProps) {
  const [{ present, arrives }, setState] = useState({ present: show, arrives: false });
  if (show && !present) setState({ present: true, arrives: true });
  if (!present) return null;
  return <Sliding {...props} show={show} arrives={arrives} onGone={() => setState({ present: false, arrives })} />;
}

function Sliding({
  show,
  width,
  arrives,
  onGone,
  testID,
  children,
}: SideColumnProps & { readonly arrives: boolean; readonly onGone: () => void }) {
  const { reduced, timing } = useTalkMotion();
  /** How much of its room it has, from 0 to 1. */
  const room = useSharedValue(arrives && !reduced ? 0 : 1);
  const there = useSharedValue(arrives ? 0 : 1);
  const gone = useEffectEvent(onGone);

  useEffect(() => {
    if (show) {
      there.set(withTiming(1, timing('fade')));
      room.set(reduced ? 1 : withTiming(1, timing('slide')));
      return () => cancelAnimation(there);
    }
    // The news comes from the UI thread, so it can be late: once this is shown again, it no longer counts.
    let current = true;
    const leave = () => {
      if (current) gone();
    };
    if (!reduced) room.set(withTiming(0, timing('slide', LEAVES_IN)));
    there.set(
      withTiming(0, timing('slide', LEAVES_IN), (finished) => {
        if (finished === true) scheduleOnRN(leave);
      }),
    );
    return () => {
      current = false;
      cancelAnimation(there);
    };
  }, [reduced, room, show, there, timing]);

  const pose = useAnimatedStyle(() => ({ width: width * room.get(), opacity: there.get() }), [width]);
  return (
    <Animated.View testID={testID} pointerEvents={show ? 'auto' : 'none'} style={[styles.cut, pose]}>
      <View style={[styles.whole, { width }]}>{children}</View>
    </Animated.View>
  );
}

const styles = StyleSheet.create({
  cut: { overflow: 'hidden' },
  /** Held at the right edge, so it goes out at the left. */
  whole: { flex: 1, flexDirection: 'row', alignSelf: 'flex-end' },
});
