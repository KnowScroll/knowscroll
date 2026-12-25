import { useEffect, useEffectEvent, useRef, useState } from 'react';
import { StyleSheet, View } from 'react-native';
import Animated, { cancelAnimation, useAnimatedStyle, useSharedValue, withTiming } from 'react-native-reanimated';
import { scheduleOnRN } from 'react-native-worklets';
import type { AppearProps } from './appear';
import { useHeight } from './use-height';
import { useTalkMotion } from './use-talk-motion';

export interface UnfoldProps extends Omit<AppearProps, 'delay'> {
  /** The air above it, in px. It comes and goes with it. */
  readonly above?: number | undefined;
}

/** As high as what is in it: not measured yet, or motion is turned down. */
const AUTO = -1;

/**
 * A piece that makes its own room in a column: it opens to the height of what is in it, follows that height when it changes,
 * and closes again when it leaves, so what stands around it glides and never jumps. Under reduced motion it fades, and its
 * height is there at once. `style` is of the part that cuts off what does not fit yet: its round corners, its shadow.
 */
export function Unfold({ show = true, onGone, ...props }: UnfoldProps) {
  const [present, setPresent] = useState(show);
  if (show && !present) setPresent(true);
  if (!present) return null;
  return (
    <Folding
      {...props}
      show={show}
      onGone={() => {
        setPresent(false);
        onGone?.();
      }}
    />
  );
}

function Folding({
  show,
  arrives = true,
  leaveFor,
  above = 0,
  onGone,
  style,
  testID,
  children,
}: UnfoldProps & { readonly show: boolean; readonly onGone: () => void }) {
  const { reduced, timing } = useTalkMotion();
  const height = useSharedValue(arrives && !reduced ? 0 : AUTO);
  const there = useSharedValue(arrives ? 0 : 1);
  /** How high what is in it is. */
  const inside = useRef<number>(undefined);
  const gone = useEffectEvent(onGone);

  const measured = useHeight((now) => {
    const before = inside.current;
    inside.current = now;
    if (reduced || !show || now === before) return;
    if (before === undefined && height.get() === AUTO) return;
    // It was as high as what is in it: from that height, not from none.
    if (height.get() === AUTO) height.set(before!);
    height.set(withTiming(now, timing('slide')));
  });

  useEffect(() => {
    if (show) {
      there.set(withTiming(1, timing('fade')));
      if (reduced) height.set(AUTO);
      else if (height.get() !== AUTO && inside.current !== undefined)
        height.set(withTiming(inside.current, timing('slide')));
      return () => cancelAnimation(there);
    }
    // The news comes from the UI thread, so it can be late: once this is shown again, it no longer counts.
    let current = true;
    const leave = () => {
      if (current) gone();
    };
    if (!reduced && inside.current !== undefined) {
      if (height.get() === AUTO) height.set(inside.current);
      height.set(withTiming(0, timing('exit', leaveFor)));
    }
    there.set(
      withTiming(0, timing('exit', leaveFor), (finished) => {
        if (finished === true) scheduleOnRN(leave);
      }),
    );
    return () => {
      current = false;
      cancelAnimation(there);
    };
  }, [height, leaveFor, reduced, show, there, timing]);

  const pose = useAnimatedStyle(() => {
    const high = height.get();
    return { opacity: there.get(), height: high === AUTO ? 'auto' : high, marginTop: above * there.get() };
  }, [above]);
  return (
    <Animated.View testID={testID} style={[styles.cut, style, pose]}>
      <View {...measured}>{children}</View>
    </Animated.View>
  );
}

const styles = StyleSheet.create({ cut: { overflow: 'hidden' } });
