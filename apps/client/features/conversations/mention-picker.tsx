import { Platform, Pressable, StyleSheet, View } from 'react-native';
import { content, spacing, radius } from '@knowscroll/design-tokens';
import { Text } from '@knowscroll/ui';
import type { MentionOption, MentionSection } from './mention-input';

/** What each part of the menu is called. A part with no option is not drawn: a room without residents has no "Living here". */
const SECTION_TITLES: Record<MentionSection, string> = {
  here: 'Here now',
  room: 'In this room',
  residents: 'Living here',
};

/**
 * The @ menu above the box (V6 P04): people with the room open, the room's other people, then its residents, each part
 * under its own title. A local draft menu: availability comes from the room's current read, never from typing or a model.
 * `options` arrive in the order they are drawn, so the arrow keys move through them as the eye does.
 */
export function MentionPicker({
  options,
  active,
  id,
  onPick,
}: {
  readonly options: readonly MentionOption[];
  readonly active: number;
  readonly id: string;
  readonly onPick: (option: MentionOption) => void;
}) {
  return (
    <View nativeID={id} role="menu" accessibilityLabel="People and residents to mention" style={styles.menu}>
      {options.length === 0 ? (
        <Text variant="meta">No matching people or residents in this room.</Text>
      ) : (
        options.map((option, index) => (
          <View key={option.id}>
            {index === 0 || options[index - 1]!.section !== option.section ? (
              <View style={styles.title}>
                <Text variant="monoXs" color={content.ink2} heading={3}>
                  {SECTION_TITLES[option.section]}
                </Text>
              </View>
            ) : null}
            <Pressable
              nativeID={`${id}-${option.id}`}
              role="menuitem"
              accessibilityLabel={`Mention ${option.name}, ${option.label}${option.status === undefined ? '' : `, ${option.status}`}`}
              accessibilityState={{ disabled: option.disabled === true }}
              disabled={option.disabled}
              onPointerDown={(event) => {
                if (Platform.OS === 'web') event.preventDefault();
              }}
              onPress={() => onPick(option)}
              style={[styles.option, index === active ? styles.active : null, option.disabled ? styles.disabled : null]}
            >
              <View
                aria-hidden
                importantForAccessibility="no-hide-descendants"
                style={[
                  styles.face,
                  option.kind === 'resident' ? styles.tile : null,
                  { backgroundColor: option.face.colour },
                ]}
              >
                <Text variant="label" color={option.face.foreground}>
                  {option.face.initial}
                </Text>
              </View>
              <View style={styles.who}>
                <Text variant="ui">{`@${option.name}`}</Text>
                <Text variant="metaS">{option.label}</Text>
              </View>
              {option.status === undefined ? null : <Text variant="metaS">{option.status}</Text>}
            </Pressable>
          </View>
        ))
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  menu: {
    backgroundColor: content.paper,
    borderWidth: 2,
    borderColor: content.ink,
    borderRadius: radius.card,
    padding: spacing[2],
    gap: spacing[1],
  },
  title: { paddingHorizontal: spacing[2], paddingTop: spacing[2], paddingBottom: spacing[1] },
  option: {
    flexDirection: 'row',
    alignItems: 'center',
    flexWrap: 'wrap',
    gap: spacing[2],
    minHeight: 48,
    padding: spacing[2],
    borderWidth: 2,
    borderColor: 'transparent',
    borderRadius: radius.md,
  },
  active: { borderColor: content.ink },
  disabled: { opacity: 0.55 },
  face: { width: 28, height: 28, borderRadius: 14, alignItems: 'center', justifyContent: 'center' },
  /** An AI's face is square, as everywhere in the room: never a person's round one. */
  tile: { borderRadius: 3 },
  who: { flexDirection: 'row', flexWrap: 'wrap', gap: spacing[2], alignItems: 'center', flexShrink: 1 },
});
