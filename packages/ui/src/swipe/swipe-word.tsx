import { useCallback, useRef, useState } from 'react';
import { Animated, StyleSheet, View } from 'react-native';
import { content, layer, radius, spacing } from '@knowscroll/design-tokens';
import { screenReaderOnly } from '../display/screen-reader-only';
import { Text } from '../text/text';
import type { Told } from './driver.types';
import type { Way } from './ways';

type Shown = Omit<Told, 'clear'> & { readonly heard: boolean };

export interface Words {
  readonly shown: Shown | undefined;
  readonly clear: Animated.Value;
}

/** Keeps the word for `SwipeWord`. It is drawn anew only when it changes; how clear it is changes with every move of a finger. */
export function useSwipeWords(): readonly [Words, (told: Told | undefined) => void] {
  const [shown, setShown] = useState<Shown | undefined>();
  const [clear] = useState(() => new Animated.Value(0));
  const last = useRef<Shown | undefined>(undefined);
  const tell = useCallback(
    (told: Told | undefined) => {
      const next =
        told === undefined || told.clear === 0
          ? undefined
          : { way: told.way, word: told.word, isEdge: told.isEdge, heard: told.isEdge && told.clear === 1 };
      clear.setValue(told?.clear ?? 0);
      const before = last.current;
      if (before?.way === next?.way && before?.word === next?.word && before?.heard === next?.heard) return;
      last.current = next;
      setShown(next);
    },
    [clear],
  );
  return [{ shown, clear }, tell];
}

/**
 * The word of a swipe, in the room the picture leaves free. It lies on top, so that it can also be read where nothing slides
 * (reduced motion). A screen reader hears only a direction that leads nowhere: of any other it hears the next one.
 */
export function SwipeWord({ words: { shown, clear }, foot }: { readonly words: Words; readonly foot: number }) {
  return (
    <>
      {shown === undefined ? null : (
        <Animated.View
          style={[
            styles.place,
            places[shown.way],
            shown.way === 'up' && { bottom: foot + spacing[3] },
            { opacity: clear },
          ]}
          pointerEvents="none"
          aria-hidden
          importantForAccessibility="no-hide-descendants"
          testID="swipe-word"
        >
          <View style={styles.pill}>
            <Text variant="uiS" color={content.paper} style={styles.words}>
              {shown.word}
            </Text>
          </View>
        </Animated.View>
      )}
      <View style={screenReaderOnly.hidden} role="status" accessibilityLiveRegion="polite" testID="swipe-edge">
        {shown?.heard === true ? <Text variant="uiS">{shown.word}</Text> : null}
      </View>
    </>
  );
}

const styles = StyleSheet.create({
  place: { position: 'absolute', zIndex: layer.toast, alignItems: 'center', justifyContent: 'center' },
  pill: {
    maxWidth: 120,
    paddingHorizontal: spacing[3],
    paddingVertical: spacing[2],
    borderRadius: radius.pill,
    backgroundColor: content.ink,
  },
  words: { textAlign: 'center' },
});

const places = StyleSheet.create<Record<Way, object>>({
  up: { left: 0, right: 0 },
  down: { left: 0, right: 0, top: spacing[5] },
  left: { top: 0, bottom: 0, right: spacing[2] },
  right: { top: 0, bottom: 0, left: spacing[2] },
});
