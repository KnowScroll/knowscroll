/**
 * A name that comes in rather than appearing: the new look fades a region's name in over {@link NAME_FADE_MS} as it is first
 * drawn, as the names of stars and planets already fade with the size of what they name (`screen-effects.ts`). A region's
 * name has no size of its own to follow (the globe is not "so many points across" to a name), so it takes a short time.
 * Under reduced motion it is there at once. Pure decoration: it takes no touch and says nothing to assistive technology (the
 * name's own button does).
 */
import { useEffect, useState, type ReactNode } from 'react';
import { Animated, StyleSheet } from 'react-native';

/** How long a name takes to come in. */
export const NAME_FADE_MS = 320;

export function NameFadeIn({
  reducedMotion,
  children,
}: {
  readonly reducedMotion: boolean;
  readonly children: ReactNode;
}) {
  const [opacity] = useState(() => new Animated.Value(reducedMotion ? 1 : 0));
  useEffect(() => {
    if (reducedMotion) {
      opacity.setValue(1);
      return;
    }
    const fade = Animated.timing(opacity, { toValue: 1, duration: NAME_FADE_MS, useNativeDriver: false });
    fade.start();
    return () => fade.stop();
  }, [opacity, reducedMotion]);
  return (
    <Animated.View pointerEvents="none" style={[StyleSheet.absoluteFill, { opacity }]}>
      {children}
    </Animated.View>
  );
}
