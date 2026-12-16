import { useEffect, useRef, useState, type RefObject } from 'react';
import { Platform, type GestureResponderEvent, type HostInstance } from 'react-native';
import { talkTiming } from '@knowscroll/design-tokens';
import { lightTick, type HoldHandle, type Point } from '@knowscroll/ui';
import { touchPoint } from './use-swipe-reply';

/** A resting finger is never quite still. Further than this it scrolls or swipes. */
const STILL = 10;

interface Touch {
  readonly start: Point;
  held: boolean;
  /** It left the place where it rested, so it may be on its way to a reaction. */
  moved: boolean;
  readonly timers: readonly ReturnType<typeof setTimeout>[];
}

/**
 * Holding a message with a finger. After `talkTiming.hold` its menu opens under a light tick, and the same finger can go
 * on to a reaction: it is still the message that hears it, so every move is passed to the menu. Lifting anywhere else
 * leaves the menu open. A mouse has ⋯ and the right click instead.
 */
export function useHold({
  target,
  menu,
  onHold,
}: {
  /** The message: its handlers sit on the same view. */
  readonly target: RefObject<HostInstance | null>;
  readonly menu: RefObject<HoldHandle | null>;
  readonly onHold: () => void;
}) {
  const touch = useRef<Touch>(undefined);
  /** Where the ring is drawn, from the corner of the message. */
  const [ring, setRing] = useState<Point | undefined>(undefined);

  const drop = () => {
    touch.current?.timers.forEach(clearTimeout);
    touch.current = undefined;
    setRing(undefined);
  };
  useEffect(() => () => touch.current?.timers.forEach(clearTimeout), []);

  useEffect(() => {
    if (Platform.OS !== 'web') return undefined;
    // React listens to moves without the right to stop them, and then the chat would scroll under a held finger.
    const node = target.current as unknown as HTMLElement | null;
    const stay = (event: TouchEvent) => {
      if (touch.current?.held === true) event.preventDefault();
    };
    node?.addEventListener('touchmove', stay, { passive: false });
    return () => node?.removeEventListener('touchmove', stay);
  }, [target]);

  const showRing = (start: Point) =>
    target.current?.measureInWindow((x, y) => {
      if (touch.current?.start === start) setRing({ x: start.x - x, y: start.y - y });
    });

  return {
    ring,
    /** A finger is on the message and may hold it. */
    touching: () => touch.current !== undefined,
    handlers: {
      onTouchStart: (event: GestureResponderEvent) => {
        drop();
        const start = touchPoint(event);
        if (start === undefined || event.nativeEvent.touches.length > 1) return;
        const held = () => {
          if (touch.current === undefined) return;
          touch.current.held = true;
          setRing(undefined);
          lightTick();
          onHold();
        };
        touch.current = {
          start,
          held: false,
          moved: false,
          timers: [setTimeout(() => showRing(start), talkTiming.holdRing), setTimeout(held, talkTiming.hold)],
        };
      },
      onTouchMove: (event: GestureResponderEvent) => {
        const current = touch.current;
        const point = touchPoint(event);
        if (current === undefined || point === undefined) return;
        const away = Math.hypot(point.x - current.start.x, point.y - current.start.y) > STILL;
        if (!current.held) {
          if (away) drop();
          return;
        }
        // The row round the message would take the same move for a swipe to reply.
        event.stopPropagation();
        if (away) current.moved = true;
        if (current.moved) menu.current?.moveTo(point);
      },
      onTouchEnd: (event: GestureResponderEvent) => {
        if (touch.current?.held === true) {
          // No click on what is under the finger now: it would press a card's button, or close the menu.
          event.preventDefault();
          event.stopPropagation();
          menu.current?.letGo();
        }
        drop();
      },
      onTouchCancel: drop,
      // On a phone this takes the touch from the list, so it does not scroll, and from a button inside the message.
      onMoveShouldSetResponderCapture: () => touch.current?.held === true,
      onResponderTerminationRequest: () => false,
    },
  };
}
