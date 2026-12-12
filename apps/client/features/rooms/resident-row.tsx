import { StyleSheet, View } from 'react-native';
import type { RoomInhabitant, RoomKit } from '@knowscroll/contracts';
import { content, spacing } from '@knowscroll/design-tokens';
import { Text } from '@knowscroll/ui';
import { ResidentMark, foregroundOnColour, residentColourOf } from './identity/room-emblem';
import { OrbitRing } from './orbit-ring';

/**
 * One resident as the people panel and the invitation card list them (V6_P02, V6_P07): the mark in the cast row's colour (drawn with
 * the room's kit when there is one), the name with the ring and its words "resident, AI", and what the role is for. The ring is always
 * drawn, so a resident is never mistaken for a person.
 */
export function ResidentRow({
  resident,
  kit,
  testID,
}: {
  readonly resident: RoomInhabitant;
  /** The room's look; without it the mark is a plain disc in the resident's colour. */
  readonly kit: RoomKit | undefined;
  readonly testID?: string;
}) {
  return (
    <View role="listitem" style={styles.row} testID={testID}>
      {kit === undefined ? (
        <View
          style={[styles.fallback, { backgroundColor: residentColourOf(resident.colour) }]}
          aria-hidden
          testID="resident-fallback-mark"
        >
          <Text variant="ui" color={foregroundOnColour(residentColourOf(resident.colour))}>
            {resident.name.slice(0, 1)}
          </Text>
        </View>
      ) : (
        <ResidentMark kit={kit} resident={resident} size={32} />
      )}
      <View style={styles.words}>
        <View style={styles.name}>
          <Text variant="bodyS">{resident.name}</Text>
          <OrbitRing size={16} label="resident, AI" />
        </View>
        <Text variant="metaS" color={content.ink2}>
          {resident.blurb}
        </Text>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  row: { flexDirection: 'row', alignItems: 'center', gap: spacing[3], minHeight: 44 },
  words: { flex: 1, minWidth: 0 },
  name: { flexDirection: 'row', alignItems: 'center', gap: spacing[1] },
  fallback: { width: 32, height: 32, borderRadius: 16, alignItems: 'center', justifyContent: 'center' },
});
