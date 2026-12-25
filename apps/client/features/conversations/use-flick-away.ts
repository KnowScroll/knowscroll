import { useEffect, useMemo, useRef, useState } from 'react';
import { Animated, Easing, Platform, type GestureResponderEvent } from 'react-native';
import { talkMotion } from '@knowscroll/design-tokens';
import { useDisplay } from '@knowscroll/ui';
import { touchPoint } from './use-swipe-reply';

/** This far up is away, however slowly. */
const FAR = 28;
/** So is this far at this speed, in px and px per ms: a flick. */
const FLICK = { far: 8, speed: 0.4 };
/** A browser's click comes this soon after the finger that made it. */
const CLICK_AFTER_MS = 400;

/**
 * Up and away with a finger (D-508, D-509): a chat banner, and the player of a thread. What it is spread on follows the finger up and not down; let go too soon, it comes
 * back. A mouse has the close button. With less motion it does not follow, and a flick still puts it away.
 */
export function useFlickAway(onAway: () => void) {
  const { reducedMotion } = useDisplay();
  const [shift] = useState(() => new Animated.Value(0));
  const touch = useRef<{ readonly from: number; readonly at: number; up: number } | undefined>(undefined);
  /** When a finger last moved up. A phone tells of the press before the finger is lifted, a browser after it. */
  const moved = useRef(0);
  const latest = useRef(onAway);
  useEffect(() => {
    latest.current = onAway;
  }, [onAway]);
  return useMemo(() => {
    const back = () => {
      const { duration, easing } = talkMotion.pop;
      Animated.timing(shift, {
        toValue: 0,
        duration,
        easing: Easing.bezier(...easing),
        useNativeDriver: Platform.OS !== 'web',
      }).start();
    };
    return {
      handlers: {
        onTouchStart: (event: GestureResponderEvent) => {
          const point = touchPoint(event);
          touch.current = point === undefined ? undefined : { from: point.y, at: Date.now(), up: 0 };
        },
        onTouchMove: (event: GestureResponderEvent) => {
          const point = touchPoint(event);
          if (touch.current === undefined || point === undefined) return;
          touch.current.up = Math.max(0, touch.current.from - point.y);
          if (touch.current.up >= FLICK.far) moved.current = Date.now();
          if (!reducedMotion) shift.setValue(-touch.current.up);
        },
        onTouchEnd: () => {
          const { up = 0, at = 0 } = touch.current ?? {};
          touch.current = undefined;
          if (up >= FLICK.far) moved.current = Date.now();
          const speed = up / Math.max(1, Date.now() - at);
          if (up >= FAR || (up >= FLICK.far && speed >= FLICK.speed)) latest.current();
          else if (up > 0) back();
        },
        onTouchCancel: () => {
          touch.current = undefined;
          back();
        },
      },
      follow: { transform: [{ translateY: shift }] },
      /** The press that comes now is the end of a flick, and no tap. */
      justFlicked: () => Date.now() - moved.current < CLICK_AFTER_MS,
    };
  }, [reducedMotion, shift]);
}
