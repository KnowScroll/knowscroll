import { useLayoutEffect, useRef, type ComponentProps, type ComponentRef } from 'react';
import { View } from 'react-native';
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
 * Out of sight it waits, and goes on from the same place when it is seen again. A browser that cannot animate shows the still
 * frame, and one that cannot tell what is in sight lets the loop run.
 */
export function EndlessMotion({ motion, still, style, testID, children }: ComponentProps<typeof NativeEndlessMotion>) {
  const moved = useRef<ComponentRef<typeof View>>(null);
  // Before the first paint, so the still frame is never seen first.
  useLayoutEffect(() => {
    if (still) return undefined;
    const element = moved.current as unknown as HTMLElement;
    if (!('animate' in element)) return undefined;
    const animation = element.animate(motion.frames.map(keyframeOf), {
      duration: motion.duration,
      easing: EASING[motion.pace],
      iterations: Infinity,
    });
    if (typeof IntersectionObserver === 'undefined') return () => animation.cancel();
    const sight = new IntersectionObserver((changes) => {
      if (changes.at(-1)?.isIntersecting === true) animation.play();
      else animation.pause();
    });
    sight.observe(element);
    return () => {
      sight.disconnect();
      animation.cancel();
    };
  }, [motion, still]);
  return (
    <View ref={moved} style={style} testID={testID}>
      {children}
    </View>
  );
}
