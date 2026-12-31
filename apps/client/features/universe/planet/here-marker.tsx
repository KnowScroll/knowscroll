import { useEffect, useState } from 'react';
import { Animated, Platform, StyleSheet, View } from 'react-native';
import { universe } from '@knowscroll/design-tokens';

/** The "you were here" dot across, in layout points. */
export const HERE_SIZE = 26;

/** The orange dot of "you were here", with a ripple unless motion is reduced. */
export function HereMarker({
  x,
  y,
  reducedMotion,
  testID,
}: {
  x: number;
  y: number;
  reducedMotion: boolean;
  testID?: string;
}) {
  const [ripple] = useState(() => new Animated.Value(0));
  useEffect(() => {
    if (reducedMotion) {
      ripple.setValue(0);
      return;
    }
    const loop = Animated.loop(
      Animated.timing(ripple, {
        toValue: 1,
        duration: 2600,
        easing: (t) => 1 - (1 - t) * (1 - t),
        // The web has no native driver: it warns and animates in JavaScript either way.
        useNativeDriver: Platform.OS !== 'web',
      }),
    );
    loop.start();
    return () => loop.stop();
  }, [reducedMotion, ripple]);
  return (
    <View
      testID={testID}
      pointerEvents="none"
      style={[styles.marker, { left: x - HERE_SIZE / 2, top: y - HERE_SIZE / 2 }]}
    >
      {reducedMotion ? null : (
        <Animated.View
          style={[
            styles.ripple,
            {
              opacity: ripple.interpolate({ inputRange: [0, 1], outputRange: [0.9, 0] }),
              transform: [{ scale: ripple.interpolate({ inputRange: [0, 1], outputRange: [0.6, 2.4] }) }],
            },
          ]}
        />
      )}
      <View style={styles.markerDot}>
        <View style={styles.markerCore} />
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  marker: { position: 'absolute', width: HERE_SIZE, height: HERE_SIZE, alignItems: 'center', justifyContent: 'center' },
  ripple: {
    position: 'absolute',
    width: HERE_SIZE,
    height: HERE_SIZE,
    borderRadius: HERE_SIZE / 2,
    borderWidth: 2,
    borderColor: '#ffffff',
  },
  markerDot: {
    width: HERE_SIZE,
    height: HERE_SIZE,
    borderRadius: HERE_SIZE / 2,
    backgroundColor: universe.orange,
    borderWidth: 2.5,
    borderColor: '#ffffff',
    alignItems: 'center',
    justifyContent: 'center',
  },
  markerCore: { width: 9, height: 9, borderRadius: 4.5, backgroundColor: '#ffffff' },
});
