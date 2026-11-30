import { useLocalSearchParams } from 'expo-router';
import { useCallback, useEffect, useState } from 'react';
import { StyleSheet, View, type LayoutChangeEvent } from 'react-native';
import { universe } from '@knowscroll/design-tokens';
import { Text, useDisplay } from '@knowscroll/ui';
import { useDocumentTitle } from '../../platform/document-title';
import { advanceClock, startClock } from '../universe/space/frame-clock';
import { BIRTH_SECONDS } from '../universe/voyage/birth/birth-curve';
import { CoreBurst } from '../universe/voyage/birth/core-burst';
import { readBirthParams } from './birth-gallery-params';

/** How long the played birth rests, after its last moment, before it starts again. */
const PAUSE_SECONDS = 1.2;

/** The birth time of a birth played in real time from the moment this mounts (when `playing`), looping after a pause. 0 when not playing. */
function useBirthClock(playing: boolean): number {
  const [t, setT] = useState(0);
  useEffect(() => {
    if (!playing) return;
    let clock = startClock();
    let handle = 0;
    const tick = (nowMs: number): void => {
      const step = advanceClock(clock, nowMs);
      clock = step.clock;
      if (step.draw) {
        // The pause shows nothing: the burst draws nothing past its end, and the loop starts the core again from rest.
        const loop = BIRTH_SECONDS + PAUSE_SECONDS;
        if (clock.t >= loop) clock = { t: clock.t - loop, lastDrawMs: clock.lastDrawMs };
        setT(clock.t);
      }
      handle = requestAnimationFrame(tick);
    };
    handle = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(handle);
  }, [playing]);
  return t;
}

/**
 * `?scene=birth` of the developer space gallery: the drawing of a star being born (`CoreBurst`) over a dark sky, in the
 * middle of the screen. By default one still at birth time `t` (`&t=1.3`), with no animation, so frames can be compared with
 * the prototype's; `&r=88` sets the core's radius (44 by default; the first core of a universe is 88) and `&play=1` plays
 * it in real time from 0 and loops after a pause (not under reduced motion). Never part of a visit; the gallery only.
 */
export function BirthGalleryPage() {
  useDocumentTitle('Birth · KnowScroll');
  const { reducedMotion } = useDisplay();
  const params = readBirthParams(useLocalSearchParams<{ t?: string; r?: string; play?: string }>());
  const playing = params.play && !reducedMotion;
  const clock = useBirthClock(playing);
  const t = params.play ? clock : params.t;
  const [size, setSize] = useState<{ width: number; height: number } | null>(null);
  const onLayout = useCallback((event: LayoutChangeEvent): void => {
    const { width, height } = event.nativeEvent.layout;
    if (width > 0 && height > 0) setSize({ width, height });
  }, []);
  // Says the burst is on the page (and at which t), for the browser spec and the stills.
  const drawn = size === null ? null : t;

  return (
    <View testID="ks-birth-page" style={styles.page} onLayout={onLayout}>
      {params.play && reducedMotion ? (
        <View style={styles.note}>
          <Text variant="label" color={universe.label2} testID="ks-birth-reduced">
            Reduced motion: the birth is not played.
          </Text>
        </View>
      ) : size === null ? null : (
        <CoreBurst centre={{ x: size.width / 2, y: size.height / 2 }} radius={params.radius} t={t} />
      )}
      {drawn === null ? null : (
        <View
          testID="ks-birth-ready"
          accessibilityLabel={`drawn t ${drawn.toFixed(3)}`}
          pointerEvents="none"
          style={styles.ready}
        />
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  page: { flex: 1, backgroundColor: '#020308', overflow: 'hidden' },
  note: { flex: 1, alignItems: 'center', justifyContent: 'center' },
  ready: { position: 'absolute', left: 0, top: 0, width: 1, height: 1 },
});
