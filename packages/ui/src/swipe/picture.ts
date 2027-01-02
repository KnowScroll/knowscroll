import { Animated, Easing } from 'react-native';
import type { Picture } from './driver.types';
import type { Offset, Size } from './swipe';

/** Android: the picture is an animated view. Its slides run on the UI thread. */
export function pictureOf(offset: Animated.ValueXY, size: () => Size): Picture {
  let now: Offset = { x: 0, y: 0 };
  // A slide on the UI thread tells where it is only while somebody listens.
  offset.addListener((value) => {
    now = value;
  });
  const put = (to: Offset) => {
    offset.stopAnimation();
    offset.setValue(to);
    now = to;
  };
  return {
    size,
    at: () => now,
    put,
    slide: (to, ms, { from, done } = {}) => {
      if (from !== undefined) put(from);
      if (ms === 0) {
        put(to);
        done?.();
        return;
      }
      Animated.timing(offset, {
        toValue: to,
        duration: ms,
        easing: Easing.bezier(0.2, 0, 0, 1),
        useNativeDriver: true,
      }).start(({ finished }) => {
        if (finished) done?.();
      });
    },
  };
}
