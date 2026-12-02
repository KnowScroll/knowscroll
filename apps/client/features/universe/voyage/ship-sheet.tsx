import { useEffect, useRef, type ComponentRef } from 'react';
import { Platform, StyleSheet, View } from 'react-native';
import { space, spacing } from '@knowscroll/design-tokens';
import { Button, IconButton, Text } from '@knowscroll/ui';

const GLASS = 'rgba(6,26,38,0.92)';
const GLASS_EDGE = 'rgba(255,255,255,0.15)';

/** What the sheet says of where the ship last landed: the place, or that it has not landed anywhere yet. */
export function shipTitle(place: string | undefined): string {
  return place === undefined ? 'You have not landed anywhere yet' : `You last landed at ${place}`;
}

/**
 * "Your ship" (Round 7.3, "MV 2.6"): what a tap on the ship opens. It says where the ship last landed and, with a place to
 * go back to, offers the one action: "Go back there". Opening it, reading it and going back are camera steps; nothing is
 * written. Escape and Close put it away.
 */
export function ShipSheet({
  place,
  onGoBack,
  onClose,
}: {
  /** Where the ship last landed, still on this map; undefined when it has not landed anywhere yet. */
  readonly place: string | undefined;
  readonly onGoBack: () => void;
  readonly onClose: () => void;
}) {
  const sheet = useRef<ComponentRef<typeof View>>(null);
  // A tap on the canvas leaves the keyboard nowhere: the sheet takes it, so a reader hears it and Escape reaches it.
  useEffect(() => {
    if (Platform.OS === 'web') (sheet.current as unknown as HTMLElement | null)?.focus();
  }, []);
  return (
    <View
      ref={sheet}
      testID="universe-ship-sheet"
      role="dialog"
      accessibilityLabel="Your ship"
      focusable
      style={styles.sheet}
      {...(Platform.OS === 'web'
        ? {
            onKeyDown: (event: {
              nativeEvent: { key?: string };
              preventDefault?: () => void;
              stopPropagation?: () => void;
            }) => {
              if (event.nativeEvent.key !== 'Escape') return;
              // The sheet takes the key: it must not go on to climb a stop (or leave the web) as well.
              event.preventDefault?.();
              event.stopPropagation?.();
              onClose();
            },
          }
        : {})}
    >
      <View style={styles.head}>
        <View style={styles.headText}>
          <Text variant="label" color={space.label2}>
            Your ship
          </Text>
          <Text variant="title" heading={2} color="#ffffff" testID="universe-ship-title">
            {shipTitle(place)}
          </Text>
        </View>
        <IconButton icon="close" label="Close" variant="onSpace" onPress={onClose} />
      </View>
      {place === undefined ? null : (
        <View style={styles.actions}>
          <Button testID="universe-ship-back" label="Go back there" variant="space" size="sm" onPress={onGoBack} />
        </View>
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  sheet: {
    backgroundColor: GLASS,
    borderColor: GLASS_EDGE,
    borderWidth: 1,
    borderRadius: 24,
    padding: spacing[4],
    gap: spacing[3],
    maxWidth: 460,
    width: '100%',
    alignSelf: 'center',
  },
  head: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: spacing[3] },
  headText: { flex: 1, minWidth: 0 },
  actions: { flexDirection: 'row', flexWrap: 'wrap', gap: spacing[2] },
});
