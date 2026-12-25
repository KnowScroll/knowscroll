import { StyleSheet, View } from 'react-native';
import { spacing } from '@knowscroll/design-tokens';
import { Button } from '@knowscroll/ui';
import { GlassSheet } from '../glass-sheet';

/** What the sheet says of where the ship last landed: the place, or that it has not landed anywhere yet. */
export function shipTitle(place: string | undefined): string {
  return place === undefined ? 'You have not landed anywhere yet' : `You last landed at ${place}`;
}

/**
 * "Your ship": what a tap on the ship opens. It says where the ship last landed and, with a place to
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
  return (
    <GlassSheet
      testID="universe-ship-sheet"
      label="Your ship"
      kicker="Your ship"
      title={shipTitle(place)}
      titleTestID="universe-ship-title"
      // A tap on the canvas leaves the keyboard nowhere: the sheet takes it, so a reader hears it and Escape reaches it.
      keyboard="tab-stop"
      onClose={onClose}
    >
      {place === undefined ? null : (
        <View style={styles.actions}>
          <Button testID="universe-ship-back" label="Go back there" variant="space" size="sm" onPress={onGoBack} />
        </View>
      )}
    </GlassSheet>
  );
}

const styles = StyleSheet.create({
  actions: { flexDirection: 'row', flexWrap: 'wrap', gap: spacing[2] },
});
