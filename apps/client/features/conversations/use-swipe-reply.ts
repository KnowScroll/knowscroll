import { useEffect, useMemo, useRef, useState } from 'react';
import { Animated, Easing, Platform, type GestureResponderEvent } from 'react-native';
import { talkMotion } from '@knowscroll/design-tokens';
import { lightTick, type Point } from '@knowscroll/ui';

/** How far a message must be dragged right to count as a reply. */
export const SWIPE_REPLY_DISTANCE = 56;
/** It stops following the finger a little past that. */
const SWIPE_LIMIT = 72;
/** A drag counts as a swipe only while it is clearly more across than down, so scrolling stays scrolling. */
const SWIPE_LOCK = 12;

/** The touch point of an event, on the web (a DOM TouchEvent) and on a phone alike. */
export function touchPoint(event: GestureResponderEvent): Point | undefined {
  const native = event.nativeEvent as unknown as {
    touches?: ArrayLike<{ pageX: number; pageY: number }>;
    pageX?: number;
    pageY?: number;
  };
  const touch = native.touches?.[0];
  if (touch !== undefined) return { x: touch.pageX, y: touch.pageY };
  return native.pageX === undefined || native.pageY === undefined ? undefined : { x: native.pageX, y: native.pageY };
}

/**
 * Swipe right to reply. It listens to touch events only, so a mouse never drags a message: a
 * desktop has the menu, the ⋯ button and the R key instead (D-053). The message follows the finger to
 * a limit, a reply arrow appears behind it and fills with a tick at 56 px, and letting go past that asks to
 * reply; either way the message springs back. Under reduced motion there is no swipe: Reply is in the menu (D-504).
 */
export function useSwipeToReply(options: {
  readonly enabled: boolean;
  readonly reducedMotion: boolean;
  readonly onReply: () => void;
}) {
  const { enabled, reducedMotion, onReply } = options;
  const [shift] = useState(() => new Animated.Value(0));
  const [caught, setCaught] = useState(false);
  const gesture = useRef<{ start: Point; swiping: boolean; ticked: boolean; across: number } | undefined>(undefined);
  const latest = useRef(onReply);
  useEffect(() => {
    latest.current = onReply;
  }, [onReply]);
  const listens = enabled && !reducedMotion;

  const parts = useMemo(() => {
    const settle = () => {
      gesture.current = undefined;
      setCaught(false);
      const { duration, easing } = talkMotion.pop;
      Animated.timing(shift, {
        toValue: 0,
        duration,
        easing: Easing.bezier(...easing),
        useNativeDriver: Platform.OS !== 'web',
      }).start();
    };
    const handlers = listens
      ? {
          onTouchStart: (event: GestureResponderEvent) => {
            const start = touchPoint(event);
            gesture.current = start === undefined ? undefined : { start, swiping: false, ticked: false, across: 0 };
          },
          onTouchMove: (event: GestureResponderEvent) => {
            const current = gesture.current;
            const point = touchPoint(event);
            if (current === undefined || point === undefined) return;
            const across = point.x - current.start.x;
            const down = Math.abs(point.y - current.start.y);
            if (!current.swiping) {
              if (across > SWIPE_LOCK && across > down * 2) current.swiping = true;
              else if (down > SWIPE_LOCK) gesture.current = undefined;
              else return;
            }
            const moved = Math.min(Math.max(across, 0), SWIPE_LIMIT);
            current.across = moved;
            shift.setValue(moved);
            const reached = moved >= SWIPE_REPLY_DISTANCE;
            if (reached !== current.ticked) {
              current.ticked = reached;
              setCaught(reached);
              if (reached) lightTick();
            }
          },
          onTouchEnd: () => {
            const current = gesture.current;
            // Where the finger lifted, not how far it once went: pulling back cancels.
            const reached = current?.swiping === true && current.across >= SWIPE_REPLY_DISTANCE;
            if (current !== undefined) settle();
            if (reached) latest.current();
          },
          onTouchCancel: settle,
        }
      : {};
    return {
      handlers,
      /** Spread into the style of the row that slides. */
      slide: { transform: [{ translateX: shift }] },
      /** 0 to 1 while the arrow shows. */
      arrow: shift.interpolate({ inputRange: [0, SWIPE_REPLY_DISTANCE], outputRange: [0, 1], extrapolate: 'clamp' }),
    };
  }, [listens, shift]);
  /** The finger is past the point where letting go asks to reply: the arrow is filled. */
  return { ...parts, caught };
}
