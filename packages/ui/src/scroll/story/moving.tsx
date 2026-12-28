import { useEffect, useState, type ReactNode } from 'react';
import { Animated, type StyleProp, type ViewStyle } from 'react-native';
import type { Look, Motion } from './motion';

/** How a part of the page looks at one moment: how clear it is and how far it stands from its place. */
export interface Place {
  readonly opacity: number;
  readonly x?: number;
  readonly y?: number;
  readonly scaleX?: number;
  /** A control that is not there now: it cannot be pressed or reached. Words are only faded, so that a screen reader still finds them. */
  readonly gone?: boolean;
}

const FAR_AWAY = -10_000;

/** Native: a part of the page that moves with the thumb, without a React render for every frame. */
export function Moving({
  motion,
  placeAt,
  style,
  pointerEvents,
  children,
}: {
  readonly motion: Motion;
  readonly placeAt: (look: Look) => Place;
  readonly style?: StyleProp<ViewStyle>;
  readonly pointerEvents?: 'none' | 'box-none' | 'auto';
  readonly children?: ReactNode;
}) {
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
