/**
 * The black hole of a galaxy as the person meets it (#928): its named button over the hole, "The heart of …" written under it
 * while the hole is small, and its card. Shared by the gallery page and the Universe's stage, so both say the same thing. The
 * hole is a button of 48 points at least, never a raycast; the card is a dialog the keys leave alone (`stage-keys.ts`).
 */
import { useEffect, useRef, type ComponentRef } from 'react';
import { Platform, Pressable, StyleSheet, View } from 'react-native';
import { universe } from '@knowscroll/design-tokens';
import { Text } from '@knowscroll/ui';
import type { HeartOnScreen } from '../voyage-control';

/** Named buttons are at least this big, layout points. */
const TARGET = 48;

/** The black hole's button, over the hole. */
function HeartButton({
  name,
  x,
  y,
  onPress,
  testID,
}: {
  readonly name: string;
  readonly x: number;
  readonly y: number;
  readonly onPress: () => void;
  readonly testID: string;
}) {
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={`${name}, a black hole`}
      onPress={onPress}
      style={[styles.target, { left: x - TARGET / 2, top: y - TARGET / 2 }]}
      testID={testID}
    />
  );
}

/**
 * The black hole of the galaxy the camera is at, in the Universe: its button over the hole and "The heart of …" written under
 * it, in small capitals, while the hole is small (`nameShare`). Never in a flight.
 */
export function HeartMark({ heart, onOpen }: { readonly heart: HeartOnScreen; readonly onOpen: () => void }) {
  return (
    <>
      {heart.nameShare > 0.02 ? (
        <View
          pointerEvents="none"
          style={[
            styles.written,
            { left: heart.x - 120, top: heart.y + heart.radiusPx * 2.6 + 6, opacity: heart.nameShare },
          ]}
          aria-hidden
          importantForAccessibility="no-hide-descendants"
        >
          <Text variant="label" color={universe.label} style={styles.writtenText}>
            {heart.name.toUpperCase()}
          </Text>
        </View>
      ) : null}
      <HeartButton name={heart.name} x={heart.x} y={heart.y} onPress={onOpen} testID="voyage-heart" />
    </>
  );
}

/**
 * The black hole's card (the prototype's, map section 3.2). `question` is the one the catalogue gives it; where the device has
 * none to read yet it is left out, and the card says what the hole is. "Fall in" begins the fall (#983) where one can be played
 * (`onFall`); where none can (a phone's own app draws no fall) the card says what the hole is and offers no button.
 */
export function HoleCard({
  name,
  question,
  onClose,
  inStack = false,
  onFall,
}: {
  readonly name: string;
  readonly question: string | null;
  readonly onClose: () => void;
  /** The card stands in the screen's own stack of sheets, above its chips (the Universe), not over the page (the gallery). */
  readonly inStack?: boolean;
  /** Begins the fall into the hole; absent where it cannot be played, and then "Fall in" is not shown. */
  readonly onFall?: () => void;
}) {
  // The card takes the keyboard as it opens, and again as it comes back from a fall (Back before the plunge): the button that had it
  // is gone, and a dialog that holds the keys must hold the focus too (the keys are heard only from inside the screen).
  const card = useRef<ComponentRef<typeof View>>(null);
  useEffect(() => {
    if (Platform.OS !== 'web') return;
    (card.current as unknown as HTMLElement | null)?.focus?.();
  }, []);
  return (
    <View
      ref={card}
      tabIndex={-1}
      style={[styles.card, inStack ? styles.inStack : null]}
      role="dialog"
      aria-modal
      accessibilityViewIsModal
      testID="galaxy-hole-card"
    >
      <View style={styles.cardTop}>
        <Text variant="label" color={universe.ink2} style={styles.kicker}>
          {`The black hole at the heart of ${name}`}
        </Text>
        <Pressable accessibilityRole="button" accessibilityLabel="Close" onPress={onClose} style={styles.close}>
          <Text variant="title" color={universe.ink}>
            ×
          </Text>
        </Pressable>
      </View>
      {question === null ? null : (
        <Text variant="title" color={universe.ink} style={styles.question}>
          {question}
        </Text>
      )}
      <Text variant="bodyS" color={universe.ink}>
        {question === null ? 'The one place everything here turns round. ' : 'The question everything here circles. '}
        You know its shape from what turns round it. When this topic outgrew one star, its first sun fell in and became
        this.
        {onFall === undefined ? '' : ' Fall in, and the whole field turns inside out around you.'}
      </Text>
      {onFall === undefined ? null : (
        <Pressable
          accessibilityRole="button"
          accessibilityLabel="Fall in"
          onPress={onFall}
          style={styles.fallIn}
          testID="galaxy-fall-in"
        >
          <Text variant="label" color={universe.paper}>
            Fall in
          </Text>
        </Pressable>
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  target: { position: 'absolute', width: TARGET, height: TARGET, borderRadius: TARGET / 2 },
  written: { position: 'absolute', width: 240, height: 16, alignItems: 'center' },
  writtenText: { textShadowColor: 'rgba(0,0,0,0.95)', textShadowRadius: 6 },
  card: {
    position: 'absolute',
    left: 12,
    right: 12,
    bottom: 16,
    maxWidth: 520,
    alignSelf: 'center',
    padding: 20,
    gap: 10,
    borderRadius: 24,
    backgroundColor: universe.paper,
  },
  inStack: { position: 'relative', left: 0, right: 0, bottom: 0, alignSelf: 'stretch', maxWidth: undefined },
  cardTop: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 8 },
  kicker: { flex: 1 },
  close: { width: TARGET, height: TARGET, alignItems: 'center', justifyContent: 'center' },
  question: { fontSize: 21, lineHeight: 25 },
  fallIn: {
    alignSelf: 'flex-start',
    minHeight: 48,
    paddingHorizontal: 22,
    borderRadius: 999,
    justifyContent: 'center',
    backgroundColor: universe.ink,
  },
});
