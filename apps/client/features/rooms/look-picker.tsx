import { Pressable, StyleSheet, View } from 'react-native';
import { PRIVATE_ROOM_LOOKS, lookOfKit } from '@knowscroll/client-core';
import type { RoomKitDraft } from '@knowscroll/contracts';
import { borderWidth, content, radius, spacing } from '@knowscroll/design-tokens';
import { useFocusRing } from '@knowscroll/ui';
import { RoomEmblem } from './identity/room-emblem';

function LookSwatch({
  name,
  kit,
  selected,
  disabled,
  onChoose,
}: {
  readonly name: string;
  readonly kit: RoomKitDraft;
  readonly selected: boolean;
  readonly disabled: boolean;
  readonly onChoose: () => void;
}) {
  const focus = useFocusRing('onLight');
  return (
    <Pressable
      {...focus.props}
      role="radio"
      aria-checked={selected}
      accessibilityState={{ checked: selected, disabled }}
      accessibilityLabel={name}
      disabled={disabled}
      onPress={onChoose}
      style={[styles.swatch, selected ? styles.swatchOn : null, focus.style]}
      testID={`look-${name.toLowerCase().replaceAll(' ', '-')}`}
    >
      <RoomEmblem kit={kit} size={32} />
    </Pressable>
  );
}

/**
 * The looks a private room can wear (V6_P09 "Look"): five swatches, each the room's own emblem in that look, one chosen. It is a
 * radio group named by the looks' words, so nobody has to see a colour to pick one. The chosen look is the one the room's kit is,
 * and none is marked for a kit that is none of them.
 */
export function LookPicker({
  kit,
  disabled = false,
  onChoose,
}: {
  readonly kit: RoomKitDraft | undefined;
  readonly disabled?: boolean;
  readonly onChoose: (kit: RoomKitDraft) => void;
}) {
  const chosen = kit === undefined ? undefined : lookOfKit(kit);
  return (
    <View role="radiogroup" accessibilityLabel="Look" style={styles.row}>
      {PRIVATE_ROOM_LOOKS.map((look) => (
        <LookSwatch
          key={look.name}
          name={look.name}
          kit={look.kit}
          selected={look === chosen}
          disabled={disabled}
          onChoose={() => onChoose(look.kit)}
        />
      ))}
    </View>
  );
}

const styles = StyleSheet.create({
  row: { flexDirection: 'row', flexWrap: 'wrap', gap: spacing[2] },
  swatch: {
    width: 48,
    height: 48,
    alignItems: 'center',
    justifyContent: 'center',
    borderRadius: radius.pill,
    borderWidth: borderWidth.regular,
    borderColor: content.rule,
    backgroundColor: content.paper,
  },
  swatchOn: { borderColor: content.ink, borderWidth: borderWidth.current },
});
