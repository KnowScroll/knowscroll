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

/**
 * The ids of the names already faded in during this visit to a planet (the stage makes a new set for each planet). A name the
 * placer drops and draws again while the globe turns is not faded in again: it is whole at once.
 */
export type FadedNames = Set<string>;

export function NameFadeIn({
  id,
  faded,
  reducedMotion,
  children,
}: {
  readonly id: string;
  readonly faded: FadedNames;
  readonly reducedMotion: boolean;
  readonly children: ReactNode;
}) {
  const [opacity] = useState(() => new Animated.Value(reducedMotion || faded.has(id) ? 1 : 0));
  useEffect(() => {
    if (reducedMotion || faded.has(id)) {
      opacity.setValue(1);
      return;
    }
    faded.add(id);
    const fade = Animated.timing(opacity, { toValue: 1, duration: NAME_FADE_MS, useNativeDriver: false });
    fade.start();
    return () => fade.stop();
  }, [opacity, reducedMotion, id, faded]);
  return (
    <Animated.View pointerEvents="none" style={[StyleSheet.absoluteFill, { opacity }]}>
      {children}
    </Animated.View>
  );
}
