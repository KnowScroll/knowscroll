import { useEffect, useState } from 'react';
import { Animated } from 'react-native';
import type { MovingProps } from './moving.types';

const FAR_AWAY = -10_000;

/** Native: a part of the page that moves with the thumb, without a React render for every frame. */
export function Moving({ motion, placeAt, style, pointerEvents, children }: MovingProps) {
  const [values] = useState(() => ({
    opacity: new Animated.Value(1),
    x: new Animated.Value(0),
    y: new Animated.Value(0),
    scaleX: new Animated.Value(1),
  }));
  useEffect(
    () =>
      motion.follow((look) => {
        const { opacity, x = 0, y = 0, scaleX = 1, gone = false } = placeAt(look);
        values.opacity.setValue(opacity);
        values.x.setValue(gone ? FAR_AWAY : x);
        values.y.setValue(y);
        values.scaleX.setValue(scaleX);
      }),
    [motion, placeAt, values],
  );
  const { opacity, x, y, scaleX } = values;
  return (
    <Animated.View
      pointerEvents={pointerEvents}
      style={[style, { opacity, transform: [{ translateX: x }, { translateY: y }, { scaleX }] }]}
    >
      {children}
    </Animated.View>
  );
}
