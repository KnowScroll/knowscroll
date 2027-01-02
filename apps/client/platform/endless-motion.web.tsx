import { useLayoutEffect, useRef, type ComponentProps, type ComponentRef } from 'react';
import { View } from 'react-native';
import { watchView } from '@knowscroll/ui';
import type { EndlessMotion as NativeEndlessMotion } from './endless-motion';
import type { LoopFrame, LoopPace } from './loop-motion';

/** The native curves as the browser writes them: `slows` exactly, `sways` to within 0.0003 of a turn. */
const EASING: Record<LoopPace, string> = {
  slows: 'cubic-bezier(0.333333, 0.666667, 0.666667, 1)',
  sways: 'cubic-bezier(0.3642, 0, 0.6358, 1)',
};

function keyframeOf({ at, opacity, translateX, translateY, scale }: LoopFrame): Keyframe {
  const transform = [
    ...(translateX === undefined ? [] : [`translateX(${String(translateX)}px)`]),
    ...(translateY === undefined ? [] : [`translateY(${String(translateY)}px)`]),
    ...(scale === undefined ? [] : [`scale(${String(scale)})`]),
  ].join(' ');
  return { offset: at, ...(opacity === undefined ? {} : { opacity }), ...(transform === '' ? {} : { transform }) };
}

/**
 * The same loop as the browser's own animation: React Native Web's `Animated` would run it in JavaScript, at every frame.
 * Out of sight it rests, and when it is seen again it is where it would have been, so loops that began together stay together.
 * A browser that cannot animate shows the still frame, and one that cannot tell what is in sight lets the loop run.
 *
 * What is watched is the parent, which stands still: give each motion a parent of its own.
 */
export function EndlessMotion({ motion, still, style, testID, children }: ComponentProps<typeof NativeEndlessMotion>) {
  const moved = useRef<ComponentRef<typeof View>>(null);
  // Before the first paint, so the still frame is never seen first.
  useLayoutEffect(() => {
    if (still) return undefined;
    const element = moved.current as unknown as HTMLElement;
    if (!('timeline' in document)) return undefined;
    const animation = element.animate(motion.frames.map(keyframeOf), {
      duration: motion.duration,
      easing: EASING[motion.pace],
      iterations: Infinity,
    });
    const began = document.timeline.currentTime ?? 0;
    const leave = watchView(element.parentElement as HTMLElement, (inView) => {
      // A start time also sets an animation going that rests.
      if (inView) animation.startTime = began;
      else animation.pause();
    });
    return () => {
      leave();
      animation.cancel();
    };
  }, [motion, still]);
  return (
    <View ref={moved} style={style} testID={testID}>
      {children}
    </View>
  );
}
