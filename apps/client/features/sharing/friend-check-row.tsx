import { Pressable, StyleSheet, View } from 'react-native';
import type { AvailabilityWord } from '@knowscroll/client-core';
import type { PublicPersonRef } from '@knowscroll/contracts';
import { borderWidth, content, radius, spacing, target as targetSize } from '@knowscroll/design-tokens';
import { Icon, spaceActivates, Text, useFocusRing } from '@knowscroll/ui';
import { PersonAvatar } from '../conversations/person-avatar';
import { PersonLine } from './person-line';

/**
 * One friend in a list where several are ticked (a thread, a private room): their face, their name, their @handle or availability
 * word, and a box. The row is a checkbox, so a screen reader says whether the friend is chosen.
 */
export function FriendCheckRow({
  person,
  word,
  selected,
  disabled,
  onToggle,
  note,
}: {
  readonly person: PublicPersonRef;
  readonly word?: AvailabilityWord | undefined;
  readonly selected: boolean;
  readonly disabled: boolean;
  readonly onToggle: () => void;
  /** A word that replaces the handle line: "Invited". */
  readonly note?: string | undefined;
}) {
  const focus = useFocusRing('onLight');
  return (
    <Pressable
      {...focus.props}
      role="checkbox"
      aria-checked={selected}
      {...spaceActivates(onToggle, disabled)}
      accessibilityLabel={note === undefined ? person.displayName : `${person.displayName}, ${note}`}
      disabled={disabled}
      onPress={onToggle}
      style={[styles.row, focus.style]}
    >
      <PersonAvatar person={person} size={40} />
      <View style={styles.rowText}>
        <Text variant="ui" numberOfLines={1}>
          {person.displayName}
        </Text>
        {note === undefined ? (
          <PersonLine handle={person.handle} word={word} />
        ) : (
          <Text variant="meta" color={content.ink2} numberOfLines={1}>
            {note}
          </Text>
        )}
      </View>
      <View style={[styles.box, selected ? styles.boxOn : null]}>
        {selected ? <Icon name="check" size={14} color={content.onAccent} /> : null}
      </View>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing[3],
    minHeight: targetSize.comfortable,
    paddingVertical: spacing[2],
    borderBottomWidth: borderWidth.hairline,
    borderBottomColor: content.rule,
  },
  rowText: { flex: 1, gap: spacing[0.5] },
  box: {
    width: 24,
    height: 24,
    borderRadius: radius.xs,
    borderWidth: borderWidth.regular,
    borderColor: content.ink,
    alignItems: 'center',
    justifyContent: 'center',
  },
  boxOn: { backgroundColor: content.accent },
});
