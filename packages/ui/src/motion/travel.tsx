import { useEffect, useEffectEvent, useRef, useState, type ReactNode } from 'react';
import { StyleSheet } from 'react-native';
import Animated, { cancelAnimation, useAnimatedStyle, useSharedValue, withTiming } from 'react-native-reanimated';
import { scheduleOnRN } from 'react-native-worklets';
import { travelDuration } from '@knowscroll/design-tokens';
import { useTalkMotion } from './use-talk-motion';

/** A square place on the layer the traveller is drawn on: its top left corner and its size. */
export interface Spot {
  readonly x: number;
  readonly y: number;
  readonly size: number;
}

export interface TravelProps {
  readonly from: Spot;
  readonly to: Spot;
  /** It is there: draw the real thing in its place and take this away. Called once. */
  readonly onArrive: () => void;
  /** What travels, drawn at `to.size`, so it is sharp when it lands. */
  readonly children: ReactNode;
  readonly testID?: string | undefined;
}

/** How high the arc rises over the straight line, by the length of the trip. */
const arcOf = (distance: number): number => Math.min(72, distance * 0.22);

/**
 * Carries a face, a world or a reaction from one place to another on an arc (Travel). It is drawn over the screen, can
 * not be touched and is not read out: what it stands for is already said by the thing that moved. Under reduced motion
 * it fades in at the end.
 */
export function Travel({ from, to, onArrive, children, testID }: TravelProps) {
  const { reduced, timing } = useTalkMotion();
  const along = useSharedValue(0);
  const distance = Math.hypot(to.x - from.x, to.y - from.y);
  const arc = arcOf(distance);
  // Set once, so a place that shifts a little on the way (a keyboard, a scroll) doesn't start the trip again.
  const [duration] = useState(() => travelDuration(distance));
  const landed = useRef(false);
  const arrive = useEffectEvent(onArrive);

  useEffect(() => {
    // The news comes from the UI thread, so it can be late: after this is taken away it no longer counts.
    let current = true;
    const land = () => {
      if (!current || landed.current) return;
      landed.current = true;
      arrive();
    };
    along.value = withTiming(1, timing('travel', duration), (finished) => {
      if (finished === true) scheduleOnRN(land);
    });
    return () => {
      current = false;
      cancelAnimation(along);
    };
  }, [along, duration, timing]);

  const start = reduced ? to : from;
  const lift = reduced ? 0 : arc;
  const pose = useAnimatedStyle(() => {
    const done = along.value;
    return {
      opacity: reduced ? done : 1,
      transform: [
        { translateX: start.x + (to.x - start.x) * done },
        { translateY: start.y + (to.y - start.y) * done - lift * 4 * done * (1 - done) },
        { scale: (start.size + (to.size - start.size) * done) / to.size },
      ],
    };
  }, [lift, reduced, start.size, start.x, start.y, to.size, to.x, to.y]);

  return (
    <Animated.View
      aria-hidden
      accessibilityElementsHidden
      importantForAccessibility="no-hide-descendants"
      pointerEvents="none"
      testID={testID}
      style={[styles.traveller, { width: to.size, height: to.size }, pose]}
    >
      {children}
    </Animated.View>
  );
}

const styles = StyleSheet.create({
  traveller: { position: 'absolute', left: 0, top: 0, transformOrigin: 'top left' },
});
